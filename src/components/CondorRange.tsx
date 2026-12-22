"use client";

import { useEffect, useId, useState } from "react";
import type { ChartData } from "@/lib/chart";
import { getSpxDay, lastSpxDay } from "@/lib/client-data";
import type { BotRules, BotState, BotTrade } from "@/lib/condor-bot";
import { winRange } from "@/lib/condor-range";
import { fmtMonthDay, nyDate } from "@/lib/dates";
import { signedUsd0 } from "@/lib/format";
import { useWidth } from "@/lib/useWidth";

const whole = (v: number) => Math.round(v).toLocaleString("en-US");

/** The condor to show: the one settling today, else the open one, else the last to settle. */
export const shownTrade = (bot: BotState): BotTrade | null => bot.settling ?? bot.open ?? bot.trades[0] ?? null;

/** Today's S&P 500 session, refreshed every few minutes. */
export function useSpxDay(): ChartData | null {
  const [day, setDay] = useState<ChartData | null>(lastSpxDay);
  useEffect(() => {
    let alive = true;
    const load = () => getSpxDay().then((d) => alive && setDay(d)).catch(() => {});
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return day;
}

/** The S&P 500 inside the range a condor needs: green wins, red loses. */
export function CondorRange({ trade, rules, spot, height = 220 }: { trade: BotTrade; rules: BotRules; spot?: number; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const id = useId();
  const day = useSpxDay();
  const { low, high } = winRange(trade, rules.feePerLeg);

  const settled = trade.close !== undefined;
  const bars = day?.points ?? [];
  const barsDate = bars.length ? nyDate(new Date(bars.at(-1)!.t)) : null;
  // A settled condor is drawn over its own settlement day; an open one over the latest session.
  const path = !settled || barsDate === trade.expiry ? bars.map((b) => b.close) : [];
  const now = trade.close ?? spot ?? path.at(-1) ?? trade.spot;
  const line = path.length >= 2 ? [...path, now] : [trade.spot, now];

  const pad = (high - low) * 0.27;
  const lo = Math.min(low - pad, ...line.map((v) => v - pad * 0.3));
  const hi = Math.max(high + pad, ...line.map((v) => v + pad * 0.3));
  const y = (v: number) => ((hi - v) / (hi - lo)) * height;
  const right = Math.max(1, width - 58);
  const x = (i: number) => (i / (line.length - 1)) * (right - 10);
  const d = line.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const inside = now > low && now < high;
  // Keep the price's label clear of the two edge labels.
  const nowY = Math.abs(y(now) - y(high)) < 16 ? y(high) + (now > high ? -16 : 16) : Math.abs(y(now) - y(low)) < 16 ? y(low) + (now < low ? 16 : -16) : y(now);

  return (
    <div
      ref={ref}
      style={{ height }}
      role="img"
      aria-label={`S&P 500 ${settled ? "closed" : "is"} at ${whole(now)}, ${inside ? "inside" : "outside"} the winning range of ${whole(low)} to ${whole(high)}`}
    >
      {width > 0 && (
        <svg width={width} height={height} className="num block" aria-hidden>
          <defs>
            <clipPath id={`${id}c`}>
              <rect width={right} height={height} rx={10} />
            </clipPath>
            <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--up)" stopOpacity={0.07} />
              <stop offset="0.5" stopColor="var(--up)" stopOpacity={0.24} />
              <stop offset="1" stopColor="var(--up)" stopOpacity={0.07} />
            </linearGradient>
          </defs>
          <g clipPath={`url(#${id}c)`}>
            <rect width={right} height={height} fill="var(--down)" opacity={0.16} />
            <rect y={y(high)} width={right} height={y(low) - y(high)} fill="var(--surface)" />
            <rect y={y(high)} width={right} height={y(low) - y(high)} fill={`url(#${id}g)`} />
          </g>
          {[high, low].map((v) => (
            <line key={v} x1={0} x2={right} y1={y(v)} y2={y(v)} stroke="var(--down)" strokeWidth={1.5} strokeDasharray="5 4" />
          ))}
          <path d={d} fill="none" stroke="var(--text)" strokeWidth={2.2} strokeLinejoin="round" />
          <circle cx={right - 10} cy={y(now)} r={9} fill="var(--text)" opacity={0.18} />
          <circle cx={right - 10} cy={y(now)} r={4.5} fill="var(--text)" />
          <g fontSize={12}>
            <text x={12} y={y(high) / 2 + 4} fill="var(--down)">
              Loses above here
            </text>
            <text x={12} y={(y(low) + height) / 2 + 4} fill="var(--down)">
              Loses below here
            </text>
            <text x={12} y={y(high) + 20} fill="var(--up)" fontWeight={600}>
              Wins in between
            </text>
          </g>
          <g fontSize={14} fontWeight={600}>
            <text x={right + 10} y={y(high) + 5} fill="var(--down)">
              {whole(high)}
            </text>
            <text x={right + 10} y={nowY + 5} fill="var(--text)">
              {whole(now)}
            </text>
            <text x={right + 10} y={y(low) + 5} fill="var(--down)">
              {whole(low)}
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}

/** The latest settled condors as a row of + and − marks, oldest first. */
export function WinStrip({ trades, count = 20 }: { trades: BotTrade[]; count?: number }) {
  const shown = trades.slice(0, count).reverse();
  if (!shown.length) return null;
  const wins = shown.filter((t) => (t.pnl ?? 0) >= 0).length;
  return (
    <div className="flex gap-1" role="img" aria-label={`Last ${shown.length} trades: ${wins} won, ${shown.length - wins} lost`}>
      {shown.map((t) => (
        <span
          key={t.date}
          title={`${fmtMonthDay(t.expiry)}: ${signedUsd0(t.pnl ?? 0)}`}
          className="grid h-8 min-w-0 flex-1 place-items-center rounded-[5px] text-xs font-semibold text-white"
          style={{ background: (t.pnl ?? 0) >= 0 ? "var(--tile-up)" : "var(--tile-down)" }}
        >
          {(t.pnl ?? 0) >= 0 ? "+" : "−"}
        </span>
      ))}
    </div>
  );
}
