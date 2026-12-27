"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Change } from "@/components/Change";
import { OrderTicket, useNow } from "@/components/CondorLive";
import { CondorRange, shownTrade, WinStrip } from "@/components/CondorRange";
import { LineChart } from "@/components/LineChart";
import { RollingNumber } from "@/components/RollingNumber";
import { tileColor } from "@/components/StockMap";
import { TickerMark } from "@/components/TickerLogo";
import { getCondorBot, getFund, getSpxDay, held, stockHref } from "@/lib/client-data";
import { botName, botQuoteTicker, type BotState } from "@/lib/condor-bot";
import { fmtMonthDay } from "@/lib/dates";
import { money, signedPct, signedUsd0 } from "@/lib/format";
import type { FundView } from "@/lib/fund";
import { MarketHours } from "@/lib/live/pricing";
import { useLivePrices } from "@/lib/live/useLivePrice";
import { liveBot, liveFund, livePortfolio, type LivePrices } from "@/lib/live/valuations";
import type { PortfolioSnapshot } from "@/lib/portfolio";

type View = "fund" | "options" | "portfolio";
const STORAGE_KEY = "installous.showcase";

// The chosen view lives in localStorage; read it as an external store so the
// server render (AI Fund) and the browser's saved choice reconcile cleanly.
const viewListeners = new Set<() => void>();
const subscribeView = (cb: () => void) => {
  viewListeners.add(cb);
  return () => void viewListeners.delete(cb);
};
function savedView(): View | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "fund" || v === "options" || v === "portfolio" ? v : null;
  } catch {
    return null;
  }
}
function saveView(v: View) {
  try {
    localStorage.setItem(STORAGE_KEY, v);
  } catch {
    // storage unavailable: the choice lasts until the page reloads
  }
  viewListeners.forEach((cb) => cb());
}
// "$25k", "$24.8k", "$25.25k": as many decimals as the ticks need, so small
// moves on a large account don't all read "$25k".
const compactDollars = (v: number) => `$${Number((v / 1000).toFixed(2))}k`;
const dollars = (v: number) => money(v);

/**
 * The dashboard's headline: the AI Fund and the Options Lab bot side by side
 * (and your own portfolio, once it has holdings). Phones show one at a time,
 * picked with an iOS-style segmented control and remembered on this device.
 */
export function ShowcaseCard({ portfolio }: { portfolio: PortfolioSnapshot | null }) {
  const saved = useSyncExternalStore(subscribeView, savedView, () => null);
  const [picked, setPicked] = useState<View | null>(null);
  const view: View = picked ?? saved ?? "fund";
  const [fund, setFund] = useState<FundView | null>(held.fund);
  const [bot, setBot] = useState<BotState | null>(held.condorBot);

  useEffect(() => {
    getFund().then(setFund).catch(() => {});
    getCondorBot().then(setBot).catch(() => {});
    // Load the S&P 500 chart alongside, so it's ready when the bot card draws.
    getSpxDay().catch(() => {});
  }, []);

  const hasPortfolio = !!portfolio && portfolio.holdings.length > 0;
  const shown: View = view === "portfolio" && !hasPortfolio ? "fund" : view;
  const choose = (v: View) => {
    setPicked(v);
    saveView(v);
  };

  // Stream prices for everything shown, and re-price it live (regular-session
  // ticks only, like the watchlist).
  const tickers = [
    ...(fund?.holdings.map((h) => h.ticker) ?? []),
    "SPY",
    ...(bot && (bot.open || bot.settling) ? [botQuoteTicker(bot.rules)] : []),
    ...(portfolio?.holdings.map((h) => h.ticker) ?? []),
  ];
  const ticks = useLivePrices(tickers);
  const prices: LivePrices = {};
  for (const [t, tick] of Object.entries(ticks)) if (tick.marketHours === MarketHours.Regular) prices[t] = tick.price;

  const tabs: { key: View; label: string }[] = [
    { key: "fund", label: "AI Fund" },
    { key: "options", label: "Options Lab" },
    ...(hasPortfolio ? [{ key: "portfolio" as const, label: "My portfolio" }] : []),
  ];

  // One panel at a time on phones; all of them on larger screens.
  const panel = (v: View, extra = "") =>
    `min-w-0 flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:flex ${shown === v ? "flex" : "hidden"} ${extra}`;

  return (
    <div>
      <div role="group" aria-label="Show" className="mb-3 flex rounded-xl border border-border bg-surface-2 p-0.5 lg:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={shown === t.key}
            onClick={() => choose(t.key)}
            className={`flex-1 rounded-[10px] px-2 py-1.5 text-[13px] font-semibold transition-colors ${
              shown === t.key ? "bg-surface text-text shadow-sm" : "text-text-2"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="AI Fund" className={panel("fund")}>
          <FundPanel fund={fund} prices={prices} />
        </section>
        <section aria-label="Options Lab" className={panel("options")}>
          <BotPanel bot={bot} prices={prices} />
        </section>
        {/* Today's order gets its own row, so the two cards stay the same height. It's empty on days off. */}
        <div className={`empty:hidden lg:col-span-2 lg:block [&>*]:mb-0 ${shown === "options" ? "" : "hidden"}`}>
          {bot && <OrderTicket bot={bot} onUpdate={setBot} name={botName(bot.rules)} />}
        </div>
        {hasPortfolio && (
          <section aria-label="My portfolio" className={panel("portfolio", "lg:col-span-2")}>
            <PortfolioPanel p={portfolio} prices={prices} />
          </section>
        )}
      </div>
    </div>
  );
}

function Headline({ label, value, change, sub, live = false, paper = false }: { label: string; value: number | null; change: ReactNode; sub?: ReactNode; live?: boolean; paper?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-2">{label}</h2>
        <span className="flex items-center gap-2">
          {live && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-up" title="Updating with live prices">
              <span className="live-dot" aria-hidden /> Live
            </span>
          )}
          {paper && <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs font-medium text-text-2">Paper money</span>}
        </span>
      </div>
      <div className="mt-1.5 text-[38px] font-semibold leading-tight tracking-tight">
        {value === null ? <span className="text-muted">…</span> : <RollingNumber value={money(value)} />}
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-sm">
        {change}
        {sub && <span className="text-text-2">{sub}</span>}
      </div>
    </div>
  );
}

/** A panel before its data: its name, and the room the rest will take, so the page below doesn't jump. */
function LoadingPanel({ label }: { label: string }) {
  return (
    <>
      <Headline label={label} value={null} change={null} paper />
      <div aria-hidden className="h-[402px] shrink-0 lg:h-[424px]" />
    </>
  );
}

function Stats({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="mt-4 grid grid-cols-3 divide-x divide-border rounded-xl bg-surface-2 py-2.5 text-center">
      {items.map((s) => (
        <div key={s.label} className="min-w-0 px-2">
          <dt className="truncate text-[11px] text-muted">{s.label}</dt>
          <dd className="num mt-0.5 truncate text-sm font-semibold">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="ml-auto mt-auto flex items-center gap-1 pt-3 text-sm font-medium text-accent">
      {children}
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
        <path d="m9 6 6 6-6 6" />
      </svg>
    </Link>
  );
}

/** The fund's line, and the S&P 500 it's measured against. */
const FUND_LINES = [
  { key: "equity", label: "AI Fund", color: "var(--accent)", area: true },
  { key: "benchmark", label: "S&P 500", color: "var(--muted)", dash: "5 4" },
];

const CHART_HEIGHT = 220;

function FundPanel({ fund, prices }: { fund: FundView | null; prices: LivePrices }) {
  if (!fund) return <LoadingPanel label="AI Fund" />;
  const v = liveFund(fund, prices, prices.SPY);
  const ahead = v.returnPercent - v.benchmarkReturnPercent;
  const history: { date: string }[] = fund.history;
  return (
    <>
      <Headline
        label="AI Fund"
        value={v.equity}
        change={<Change value={v.returnPercent} />}
        live={v.live}
        paper
        sub={`since ${fmtMonthDay(fund.startDate)}`}
      />
      {fund.history.length >= 2 && (
        <div className="mt-3">
          <LineChart
            data={history}
            series={FUND_LINES}
            behind="benchmark"
            formatX={fmtMonthDay}
            formatY={compactDollars}
            formatValue={dollars}
            yAxisWidth={48}
            height={CHART_HEIGHT}
            caption="AI Fund value vs S&P 500 by day"
          />
        </div>
      )}
      <Stats
        items={[
          { label: "S&P 500", value: signedPct(v.benchmarkReturnPercent) },
          { label: ahead >= 0 ? "Ahead by" : "Behind by", value: <span className={ahead >= 0 ? "text-up" : "text-down"}>{Math.abs(ahead).toFixed(2)} pts</span> },
          { label: "Holdings", value: fund.holdings.length },
        ]}
      />
      {/* What it holds, coloured by each one's return since it was bought. */}
      <div className="mt-3 flex gap-1">
        {fund.holdings.map((h) => (
          <Link
            key={h.ticker}
            href={stockHref(h.ticker)}
            title={`${h.name}: ${signedPct(h.gainPercent)} since bought`}
            aria-label={`${h.name}, ${signedPct(h.gainPercent)} since bought`}
            className={`grid h-8 min-w-0 flex-1 place-items-center overflow-hidden rounded-[7px] hover:brightness-110 ${h.gainPercent === null ? "text-text" : "text-white"}`}
            style={{ background: tileColor(h.gainPercent, 15) }}
          >
            <TickerMark ticker={h.ticker} size={17} />
          </Link>
        ))}
      </div>
      <More href="/fund">Holdings &amp; trades</More>
    </>
  );
}

function BotPanel({ bot, prices }: { bot: BotState | null; prices: LivePrices }) {
  const price = bot ? prices[botQuoteTicker(bot.rules)] : undefined;
  const now = useNow(5000, price !== undefined);
  if (!bot) return <LoadingPanel label="Options Lab" />;
  // With a condor open, the account is marked live (bought back now).
  const v = liveBot(bot, price, now);
  const trade = shownTrade(bot);
  const wins = bot.trades.filter((t) => (t.pnl ?? 0) >= 0).length;
  const last = bot.trades[0];
  const worst = Math.min(0, ...bot.trades.map((t) => t.pnl ?? 0));
  const result = (x: number) => <span className={x >= 0 ? "text-up" : "text-down"}>{signedUsd0(x)}</span>;
  return (
    <>
      <Headline
        label="Options Lab"
        value={v.equity}
        change={<Change value={(v.equity / bot.rules.startCash - 1) * 100} />}
        sub={v.live ? `if closed now · open trade ${signedUsd0(v.unsettled)}` : `since ${fmtMonthDay(bot.startDate)}`}
        live={v.live}
        paper
      />
      <div className="mt-3">
        {trade ? (
          <>
            <CondorRange trade={trade} rules={bot.rules} spot={price} height={CHART_HEIGHT} />
            <p className="mt-1.5 text-xs text-muted">
              {trade.close !== undefined ? `Last trade: the S&P 500 on ${fmtMonthDay(trade.expiry)}` : `Open trade: settles ${fmtMonthDay(trade.expiry)} at the close`}
            </p>
          </>
        ) : (
          <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-text-2">The bot places its first trade right after a market day&apos;s close.</p>
        )}
      </div>
      <Stats
        items={[
          { label: "Last trade", value: last?.pnl !== undefined ? result(last.pnl) : "—" },
          { label: "Won", value: bot.trades.length ? `${wins} of ${bot.trades.length}` : "—" },
          { label: "Biggest loss", value: worst < 0 ? result(worst) : "—" },
        ]}
      />
      <div className="mt-3 empty:hidden">
        <WinStrip trades={bot.trades} />
      </div>
      <More href="/options">Options Lab</More>
    </>
  );
}

function PortfolioPanel({ p, prices }: { p: PortfolioSnapshot; prices: LivePrices }) {
  const v = livePortfolio(p, prices);
  return (
    <>
      <Headline label="My portfolio" value={v.value} change={<Change value={v.dayPercent} />} sub="today" live={v.live} />
      <Stats
        items={[
          { label: "Today", value: money(v.day) },
          { label: "Total gain", value: <span className={v.gain >= 0 ? "text-up" : "text-down"}>{money(v.gain)}</span> },
          { label: "Positions", value: p.holdings.length },
        ]}
      />
      <More href="/portfolio">Portfolio</More>
    </>
  );
}
