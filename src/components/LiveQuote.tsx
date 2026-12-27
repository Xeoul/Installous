"use client";

import { Change } from "@/components/Change";
import { RollingNumber } from "@/components/RollingNumber";
import { money } from "@/lib/format";
import { MarketHours } from "@/lib/live/pricing";
import { useLivePrice } from "@/lib/live/useLivePrice";

/**
 * A stock's price and today's change for a list row, ticking with streamed
 * prices while the market's open. Each one listens for its own stock, so a
 * tick redraws this price and not the whole list.
 */
export function LiveQuote({
  ticker,
  price,
  changePercent,
  after,
  className = "",
}: {
  ticker: string;
  price: number | null;
  changePercent: number | null;
  /** Ignore streamed prices up to this time (epoch ms): the given price is at least as new. */
  after?: number;
  className?: string;
}) {
  const tick = useLivePrice(ticker);
  const live = tick?.marketHours === MarketHours.Regular && (after === undefined || tick.time > after) ? tick : null;
  const shown = live ? live.price : price;
  return (
    <>
      <div className={`num ${className}`}>{shown !== null ? <RollingNumber value={money(shown)} /> : money(shown)}</div>
      <Change value={live?.changePercent ?? changePercent} className="text-xs" />
    </>
  );
}
