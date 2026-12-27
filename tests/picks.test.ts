import { beforeEach, describe, expect, it, vi } from "vitest";

const yahoo = vi.hoisted(() => ({ quote: vi.fn(), quoteSummary: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("yahoo-finance2", () => ({
  default: class {
    quote = yahoo.quote;
    quoteSummary = yahoo.quoteSummary;
  },
}));

const quoteOf = (symbol: string) => ({ symbol, longName: `${symbol} Inc`, regularMarketPrice: symbol.length * 100, marketCap: 1e9 });

describe("buildPicks", () => {
  beforeEach(() => {
    vi.resetModules();
    yahoo.quote.mockReset();
    yahoo.quoteSummary.mockReset().mockResolvedValue({});
  });

  async function load(watchlist: string[]) {
    const { buildPicks } = await import("@/lib/picks");
    const { DEFAULT_UNIVERSE } = await import("@/lib/universe");
    return { buildPicks, picks: await buildPicks(watchlist), count: new Set([...DEFAULT_UNIVERSE, ...watchlist]).size };
  }

  it("asks for every quote in one request, and none while they're cached", async () => {
    yahoo.quote.mockImplementation(async (t: string[]) => t.map(quoteOf));
    const { buildPicks, picks, count } = await load(["ZZZZ"]);
    expect(yahoo.quote).toHaveBeenCalledTimes(1);
    expect(picks).toHaveLength(count);
    expect(picks.find((p) => p.ticker === "ZZZZ")).toMatchObject({ name: "ZZZZ Inc", price: 400, onWatchlist: true });
    await buildPicks(["ZZZZ"]);
    expect(yahoo.quote).toHaveBeenCalledTimes(1);
  });

  it("asks one by one if that request fails", async () => {
    yahoo.quote.mockImplementation(async (t: string | string[]) => {
      if (Array.isArray(t)) throw new Error("busy");
      return quoteOf(t);
    });
    const { picks, count } = await load([]);
    expect(picks).toHaveLength(count);
    expect(yahoo.quote).toHaveBeenCalledTimes(1 + count);
  });

  it("leaves out a ticker that doesn't exist", async () => {
    yahoo.quote.mockImplementation(async (t: string | string[]) => (Array.isArray(t) ? t.filter((x) => x !== "NOPE").map(quoteOf) : undefined));
    const { picks, count } = await load(["NOPE"]);
    expect(picks).toHaveLength(count - 1);
    expect(picks.some((p) => p.ticker === "NOPE")).toBe(false);
  });
});
