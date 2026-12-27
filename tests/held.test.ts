import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFund, getHistory, getNews, getPicks, held, removeFromWatchlist } from "@/lib/client-data";

// `held` must never show anything older than the getters would have.
describe("held", () => {
  let calls: string[];

  beforeEach(() => {
    calls = [];
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return url.includes("/news/FAIL") ? Response.json({ error: "no" }, { status: 500 }) : Response.json([{ n: calls.length }]);
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is null until the data has arrived, and never asks for it", async () => {
    expect(held.fund()).toBeNull();
    const loading = getFund();
    expect(held.fund()).toBeNull();
    const fund = await loading;
    expect(held.fund()).toBe(fund);
    expect(calls).toHaveLength(1);
  });

  it("lets go when the getter would ask again", async () => {
    const day = await getHistory("aapl", "1d");
    vi.advanceTimersByTime(29_999);
    expect(held.history("AAPL", "1d")).toBe(day);
    expect(held.history("AAPL", "1y")).toBeNull();
    vi.advanceTimersByTime(1);
    expect(held.history("AAPL", "1d")).toBeNull();
    expect(await getHistory("AAPL", "1d")).not.toBe(day);
    expect(calls).toHaveLength(2);
  });

  it("is cleared by a change to the watchlist", async () => {
    const picks = await getPicks();
    expect(held.picks()).toBe(picks);
    await removeFromWatchlist("AAPL");
    expect(held.picks()).toBeNull();
  });

  it("doesn't hold failures", async () => {
    await expect(getNews("FAIL")).rejects.toThrow("no");
    expect(held.news("FAIL")).toBeNull();
  });
});
