// Client-side data access. In the full app this calls the /api routes; in the
// static demo (NEXT_PUBLIC_DEMO=1) it reads the JSON snapshot published with
// the site and keeps the visitor's watchlist, holdings and profile in this
// browser's localStorage.
import { preload } from "react-dom";
import type { AdvisorData } from "./advisor-core";
import type { ChartData, ChartRange } from "./chart";
import type { BotState } from "./condor-bot";
import { DEFAULT_PROFILE, DEFAULT_WATCHLIST } from "./defaults";
import type { BacktestView } from "./backtest";
import type { FundView } from "./fund";
import type { Fundamentals, NewsItem, Quote, SearchResult, StockEvents } from "./market";
import { computePortfolio, mergeHolding, type Pick, type PortfolioSnapshot } from "./portfolio";
import type { StockScore } from "./scoring";
import type { Holding, InvestorProfile } from "./store";

export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export interface StockData {
  fundamentals: Fundamentals;
  score: StockScore;
}

export function stockHref(ticker: string) {
  return `/stock?symbol=${encodeURIComponent(ticker)}`;
}

function normalize(ticker: string) {
  return ticker.trim().toUpperCase();
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status})`);
  return body as T;
}

// Full app: keep recent API reads in memory, so coming back to a page (or two
// components asking for the same data) is instant instead of another request.
// Writes clear the entries they change.
const apiCache = new Map<string, { at: number; value: Promise<unknown> }>();

// What each cached request answered, once it has, so a page can read it
// without waiting (see `held`).
const answers = new WeakMap<Promise<unknown>, unknown>();

function remember<T>(p: Promise<T>): Promise<T> {
  p.then((v) => answers.set(p, v)).catch(() => {});
  return p;
}

const answerOf = <T>(p: Promise<unknown> | undefined) => ((p && answers.get(p)) ?? null) as T | null;

function cachedJson<T>(url: string, ttlMs: number): Promise<T> {
  const hit = apiCache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = remember(json<T>(url));
  apiCache.set(url, { at: Date.now(), value });
  value.catch(() => apiCache.delete(url));
  return value;
}

function invalidate(...prefixes: string[]) {
  for (const key of apiCache.keys()) if (prefixes.some((p) => key.startsWith(p))) apiCache.delete(key);
}

const MARKET_TTL = 60_000;
const USER_TTL = 30_000;
/** Shorter than the 1D chart's one-minute refresh, so each refresh gets new data. */
const HISTORY_TTL = 30_000;
/** Things that change when the watchlist, holdings or profile do. */
const USER_DATA = ["/api/watchlist", "/api/portfolio", "/api/picks", "/api/profile"];

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// ---------------------------------------------------------------------------
// Demo snapshot + browser storage

const snapshotCache = new Map<string, Promise<unknown>>();

function snapshot<T>(path: string, notFound?: string): Promise<T> {
  let p = snapshotCache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${BASE_PATH}/demo-data/${path}`).then(async (r) => {
      if (r.status === 404 && notFound) throw new Error(notFound);
      if (!r.ok) throw new Error(`Couldn't load demo data (${r.status})`);
      return r.json() as Promise<T>;
    });
    p.catch(() => snapshotCache.delete(path));
    snapshotCache.set(path, remember(p));
  }
  return p;
}

const notInDemo = (t: string) =>
  `${t} isn't in the demo's data set. The live demo covers about 50 large-cap US stocks; run Installous locally to research any ticker.`;

interface LocalStore {
  watchlist: string[];
  holdings: Holding[];
  profile: InvestorProfile;
}

const STORE_KEY = "installous.demo.store.v1";

function readLocal(): LocalStore {
  const fallback: LocalStore = { watchlist: [...DEFAULT_WATCHLIST], holdings: [], profile: { ...DEFAULT_PROFILE } };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<LocalStore>) } : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(mutate: (s: LocalStore) => void): LocalStore {
  const s = readLocal();
  mutate(s);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable (private mode etc.); changes last for this page view only.
  }
  return s;
}

const demoQuotes = () => snapshot<Record<string, Quote>>("quotes.json");

async function demoSupports(ticker: string): Promise<boolean> {
  return ticker in (await demoQuotes());
}

// ---------------------------------------------------------------------------
// Public API used by the pages

/** The AI Fund's latest published state. */
export function getFund(): Promise<FundView> {
  if (DEMO) return snapshot("fund.json");
  return cachedJson("/api/fund", MARKET_TTL);
}

/** The AI Fund rules replayed over the last 5 years. */
export function getBacktest(): Promise<BacktestView> {
  if (DEMO) return snapshot("backtest.json");
  return cachedJson("/api/backtest", 10 * MARKET_TTL);
}

/** The live SPY condor bot's latest published state. */
export function getCondorBot(): Promise<BotState> {
  if (DEMO) return snapshot("condor.json");
  return cachedJson("/api/condor", MARKET_TTL);
}

/** The bot's latest published state, skipping every cache (to catch an order as it fills). */
export async function refreshCondorBot(): Promise<BotState> {
  const url = DEMO ? `${BASE_PATH}/demo-data/condor.json` : "/api/condor";
  const bot = await json<BotState>(`${url}?t=${Date.now()}`, { cache: "no-store" });
  const fresh = remember(Promise.resolve(bot));
  if (DEMO) snapshotCache.set("condor.json", fresh);
  else apiCache.set("/api/condor", { at: Date.now(), value: fresh });
  return bot;
}


export function getStock(ticker: string): Promise<StockData> {
  const t = normalize(ticker);
  if (DEMO) return snapshot(`stock/${t}.json`, notInDemo(t));
  return cachedJson(`/api/stock/${encodeURIComponent(t)}`, MARKET_TTL);
}

export function getHistory(ticker: string, range: ChartRange): Promise<ChartData> {
  const t = normalize(ticker);
  if (DEMO) return snapshot(`history/${t}/${range}.json`, notInDemo(t));
  return cachedJson(`/api/history/${encodeURIComponent(t)}?range=${range}`, HISTORY_TTL);
}

// The S&P 500's session so far, saved every few minutes by the condor bot's
// run on the fund-data branch (scripts/spx-bars.ts). GitHub's API serves it
// fresh; the raw file can lag up to five minutes; the demo snapshot lags more.
const SPX_DAY_SOURCES: [string, RequestInit?][] = [
  ["https://api.github.com/repos/Xeoul/Installous/contents/spx-1d.json?ref=fund-data", { headers: { Accept: "application/vnd.github.raw" } }],
  ["https://raw.githubusercontent.com/Xeoul/Installous/fund-data/spx-1d.json"],
];
let spxDay: { at: number; day: Promise<ChartData> } | null = null;

/** The latest S&P 500 bars already loaded on this page, if any (for an instant first paint). */
export let lastSpxDay: ChartData | null = null;

/** The S&P 500's latest session (5-minute bars), shared across the page and refetched after a minute. */
export function getSpxDay(): Promise<ChartData> {
  if (spxDay && Date.now() - spxDay.at < 60_000) return spxDay.day;
  const day = (async () => {
    if (!DEMO) return getHistory("^GSPC", "1d");
    const sources: [string, RequestInit?][] = [...SPX_DAY_SOURCES, [`${BASE_PATH}/demo-data/spx-1d.json?t=${Math.floor(Date.now() / 60_000)}`]];
    for (const [url, init] of sources) {
      try {
        const r = await fetch(url, { cache: "no-store", ...init });
        if (r.ok) return (await r.json()) as ChartData;
      } catch {
        // try the next source
      }
    }
    throw new Error("Couldn't load the S&P 500 chart");
  })();
  day.then((d) => (lastSpxDay = d)).catch(() => (spxDay = null));
  spxDay = { at: Date.now(), day };
  return day;
}

export function getEvents(ticker: string): Promise<StockEvents> {
  const t = normalize(ticker);
  if (DEMO) return snapshot(`events/${t}.json`, notInDemo(t));
  return cachedJson(`/api/events/${encodeURIComponent(t)}`, 10 * MARKET_TTL);
}

export function getNews(ticker: string): Promise<NewsItem[]> {
  const t = normalize(ticker);
  if (DEMO) return snapshot<NewsItem[]>(`news/${t}.json`).catch(() => []);
  return cachedJson(`/api/news/${encodeURIComponent(t)}`, 5 * MARKET_TTL);
}

export async function getPicks(): Promise<Pick[]> {
  if (!DEMO) return cachedJson("/api/picks", USER_TTL);
  return markWatched(await snapshot<Pick[]>("picks.json"));
}

function markWatched(picks: Pick[]): Pick[] {
  const { watchlist } = readLocal();
  return picks.map((p) => ({ ...p, onWatchlist: watchlist.includes(p.ticker) }));
}

export async function searchTickers(q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  if (!DEMO) return json(`/api/search?q=${encodeURIComponent(q)}`, { signal });
  const all = await snapshot<SearchResult[]>("search.json");
  const needle = q.trim().toLowerCase();
  const starts = all.filter((r) => r.ticker.toLowerCase().startsWith(needle));
  const rest = all.filter((r) => !starts.includes(r) && r.name.toLowerCase().includes(needle));
  return [...starts, ...rest].slice(0, 8);
}

export async function getSparklines(tickers: string[]): Promise<Record<string, ChartData>> {
  if (tickers.length === 0) return {};
  if (!DEMO) return cachedJson(sparklinesUrl(tickers), MARKET_TTL);
  return only(await snapshot<Record<string, ChartData>>("sparklines.json"), tickers);
}

const sparklinesUrl = (tickers: string[]) => `/api/sparklines?tickers=${tickers.map(encodeURIComponent).join(",")}`;
const only = (all: Record<string, ChartData>, tickers: string[]) =>
  Object.fromEntries(tickers.filter((t) => all[t]).map((t) => [t, all[t]]));

export async function getWatchlist(): Promise<Quote[]> {
  if (!DEMO) return cachedJson("/api/watchlist", USER_TTL);
  return localWatchlist(await demoQuotes());
}

const localWatchlist = (quotes: Record<string, Quote>): Quote[] =>
  readLocal().watchlist.map((t) => quotes[t] ?? { ticker: t, name: t, price: null, change: null, changePercent: null });

export async function addToWatchlist(ticker: string): Promise<string[]> {
  const t = normalize(ticker);
  if (!DEMO) return json<string[]>("/api/watchlist", send("POST", { ticker: t })).finally(() => invalidate(...USER_DATA));
  if (!(await demoSupports(t))) throw new Error(notInDemo(t));
  return writeLocal((s) => {
    if (!s.watchlist.includes(t)) s.watchlist.push(t);
  }).watchlist;
}

export async function removeFromWatchlist(ticker: string): Promise<string[]> {
  const t = normalize(ticker);
  if (!DEMO) return json<string[]>("/api/watchlist", send("DELETE", { ticker: t })).finally(() => invalidate(...USER_DATA));
  return writeLocal((s) => {
    s.watchlist = s.watchlist.filter((w) => w !== t);
  }).watchlist;
}

export async function getPortfolio(): Promise<PortfolioSnapshot> {
  if (!DEMO) return cachedJson("/api/portfolio", USER_TTL);
  return localPortfolio(await demoQuotes());
}

function localPortfolio(quotes: Record<string, Quote>): PortfolioSnapshot {
  const s = readLocal();
  return computePortfolio(s.holdings, quotes, s.watchlist);
}

export async function addHolding(ticker: string, shares: number, price: number): Promise<PortfolioSnapshot> {
  const t = normalize(ticker);
  if (!DEMO) return json<PortfolioSnapshot>("/api/portfolio", send("POST", { ticker: t, shares, price })).finally(() => invalidate(...USER_DATA));
  if (!(await demoSupports(t))) throw new Error(notInDemo(t));
  writeLocal((s) => {
    s.holdings = mergeHolding(s.holdings, t, shares, price);
  });
  return getPortfolio();
}

export async function removeHolding(ticker: string): Promise<PortfolioSnapshot> {
  const t = normalize(ticker);
  if (!DEMO) return json<PortfolioSnapshot>("/api/portfolio", send("DELETE", { ticker: t })).finally(() => invalidate(...USER_DATA));
  writeLocal((s) => {
    s.holdings = s.holdings.filter((h) => h.ticker !== t);
  });
  return getPortfolio();
}

export async function getProfile(): Promise<InvestorProfile> {
  if (!DEMO) return cachedJson("/api/profile", USER_TTL);
  return readLocal().profile;
}

export async function saveProfile(profile: InvestorProfile): Promise<InvestorProfile> {
  if (!DEMO) return json<InvestorProfile>("/api/profile", send("PUT", profile)).finally(() => invalidate(...USER_DATA));
  return writeLocal((s) => {
    s.profile = profile;
  }).profile;
}

const heldSnapshot = <T>(path: string) => answerOf<T>(snapshotCache.get(path));

function heldJson<T>(url: string, ttlMs: number): T | null {
  const hit = apiCache.get(url);
  return hit && Date.now() - hit.at < ttlMs ? answerOf<T>(hit.value) : null;
}

/**
 * What each getter above would answer right now from memory, or null if it
 * would have to ask. Pages start from this, so coming back to one draws it
 * complete in the page change instead of showing its loading state until the
 * change has played. The time limits are the getters' own: nothing is older
 * than it would have been anyway.
 */
export const held = {
  fund: () => (DEMO ? heldSnapshot<FundView>("fund.json") : heldJson<FundView>("/api/fund", MARKET_TTL)),
  condorBot: () => (DEMO ? heldSnapshot<BotState>("condor.json") : heldJson<BotState>("/api/condor", MARKET_TTL)),
  stock: (ticker: string) => {
    const t = normalize(ticker);
    return DEMO ? heldSnapshot<StockData>(`stock/${t}.json`) : heldJson<StockData>(`/api/stock/${encodeURIComponent(t)}`, MARKET_TTL);
  },
  history: (ticker: string, range: ChartRange) => {
    const t = normalize(ticker);
    return DEMO
      ? heldSnapshot<ChartData>(`history/${t}/${range}.json`)
      : heldJson<ChartData>(`/api/history/${encodeURIComponent(t)}?range=${range}`, HISTORY_TTL);
  },
  events: (ticker: string) => {
    const t = normalize(ticker);
    return DEMO ? heldSnapshot<StockEvents>(`events/${t}.json`) : heldJson<StockEvents>(`/api/events/${encodeURIComponent(t)}`, 10 * MARKET_TTL);
  },
  news: (ticker: string) => {
    const t = normalize(ticker);
    return DEMO ? heldSnapshot<NewsItem[]>(`news/${t}.json`) : heldJson<NewsItem[]>(`/api/news/${encodeURIComponent(t)}`, 5 * MARKET_TTL);
  },
  picks: () => {
    if (!DEMO) return heldJson<Pick[]>("/api/picks", USER_TTL);
    const picks = heldSnapshot<Pick[]>("picks.json");
    return picks && markWatched(picks);
  },
  watchlist: () => {
    if (!DEMO) return heldJson<Quote[]>("/api/watchlist", USER_TTL);
    const quotes = heldSnapshot<Record<string, Quote>>("quotes.json");
    return quotes && localWatchlist(quotes);
  },
  sparklines: (tickers: string[]) => {
    if (!DEMO) return heldJson<Record<string, ChartData>>(sparklinesUrl(tickers), MARKET_TTL);
    const all = heldSnapshot<Record<string, ChartData>>("sparklines.json");
    return all && only(all, tickers);
  },
  portfolio: () => {
    if (!DEMO) return heldJson<PortfolioSnapshot>("/api/portfolio", USER_TTL);
    const quotes = heldSnapshot<Record<string, Quote>>("quotes.json");
    return quotes && localPortfolio(quotes);
  },
};

/**
 * Demo: have the browser fetch a page's data along with its scripts, instead
 * of after they've loaded and run. Only while the static page is being built;
 * moving between pages in the app reads from memory.
 */
export function preloadDemo(...paths: string[]) {
  if (!DEMO || typeof window !== "undefined") return;
  for (const p of paths) preload(`${BASE_PATH}/demo-data/${p}`, { as: "fetch", crossOrigin: "anonymous" });
}

/** Advisor tools backed by the demo snapshot, for the in-browser advisor. */
export const demoAdvisorData: AdvisorData = {
  stock: getStock,
  history: getHistory,
  search: (q) => searchTickers(q),
  portfolio: getPortfolio,
  topPicks: getPicks,
  news: getNews,
  events: getEvents,
  addToWatchlist,
};
