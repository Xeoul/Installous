"use client";

import { useEffect, useState } from "react";
import { CondorRange } from "@/components/CondorRange";
import { OrderTicket, PositionCard, TradeHistory, useNow } from "@/components/CondorLive";
import { Change } from "@/components/Change";
import { FundChart } from "@/components/FundChart";
import { RollingNumber } from "@/components/RollingNumber";
import { getCondorBot, getSpxDay, held, preloadDemo } from "@/lib/client-data";
import { botName, botQuoteTicker, peakEquity, riskNow, type BotState, type BotTrade } from "@/lib/condor-bot";
import { winRange } from "@/lib/condor-range";
import { fmtMonthDay, fmtWeekday as fmtDate, nyDate } from "@/lib/dates";
import { signedUsd0 as signed, usd0 } from "@/lib/format";
import { MarketHours } from "@/lib/live/pricing";
import { liveBot } from "@/lib/live/valuations";
import { useLivePrice, useLiveTail } from "@/lib/live/useLivePrice";
import { upcomingNews } from "@/lib/news-days";

const strikes = (t: BotTrade) => `${t.putLong}/${t.putShort}p · ${t.callShort}/${t.callLong}c`;
const DEFAULT_LEVELS = [1, 3, 6];
const ACCOUNT_LINE = [{ key: "equity", label: "Bot account", color: "var(--accent)", area: true }];

/** The live paper bot: SPX iron condors held to the next day's close, sized by the level ladder. */
export function CondorBot() {
  preloadDemo("condor.json");
  const [bot, setBot] = useState<BotState | null>(held.condorBot);
  const [error, setError] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    getCondorBot()
      .then(setBot)
      .catch(() => setError(true));
    // Load the S&P 500 chart alongside, so it's ready when the position card draws.
    getSpxDay().catch(() => {});
  }, []);

  const r = bot?.rules;
  // Older published states predate the level ladder.
  const levels = r?.levels ?? DEFAULT_LEVELS;
  const level = bot?.level ?? 0;
  // Size after the open condor settles: back to level 1 on a win, up a level on a loss (past the top, start over).
  const openLevel = bot?.open?.level ?? level;
  const afterLoss = openLevel + 1 >= levels.length ? levels[0] : levels[openLevel + 1];
  // Risk-sized bots: the share of the account the next condor risks, and how far it sits below its high.
  const risk = bot ? riskNow(bot) : null;
  const below = bot ? 1 - bot.equity / peakEquity(bot) : 0;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const wins = bot?.trades.filter((t) => (t.pnl ?? 0) >= 0).length ?? 0;
  const last = bot?.trades[0];
  const worst = Math.min(0, ...(bot?.trades.map((t) => t.pnl ?? 0) ?? []));
  // Each settled trade's result, by the day it settled, for the dots on the account chart.
  const results = new Map(bot?.trades.map((t) => [t.expiry, t.pnl ?? 0]));
  // Open condors are marked live from the index's streamed price, like positions in a brokerage app.
  const positions = [bot?.settling, bot?.open].filter((t): t is BotTrade => !!t);
  const ticker = positions.length && r ? botQuoteTicker(r) : null;
  const name = r ? botName(r) : "SPX";
  const live = useLivePrice(ticker);
  const tail = useLiveTail(ticker, 15_000);
  const spot = live?.price ?? positions.at(-1)?.spot;
  // The account with the open condors marked live (bought back now), like the position card.
  const now = useNow(5000, live?.marketHours === MarketHours.Regular);
  const v = bot ? liveBot(bot, live?.price, now) : null;
  const skips = upcomingNews(nyDate(new Date()), 3);

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-2">
          {positions.length > 0 && !bot?.bust && <span className="live-dot" aria-hidden />}
          Live {name} {risk ? "condor" : "martingale"} bot
        </h2>
        {bot && (
          <span className="text-xs text-muted">
            Started {fmtDate(bot.startDate)} · updated {new Date(bot.updatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
          </span>
        )}
      </div>

      {error ? (
        <p className="text-sm text-text-2">The bot&apos;s first update hasn&apos;t been published yet. It starts trading on the next market day.</p>
      ) : !bot || !r ? (
        <div className="h-40 animate-pulse rounded-lg bg-surface-2" />
      ) : (
        <>
          <OrderTicket bot={bot} onUpdate={setBot} name={name} />
          {spot !== undefined &&
            positions.map((t) => (
              <PositionCard key={t.date} trade={t} rules={r} name={name} spot={spot} quoted={!!live} live={live?.marketHours === MarketHours.Regular} tail={tail} />
            ))}
          <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
            <Tile
              label={v?.live ? "Account · live" : "Account"}
              value={usd0(v?.equity ?? bot.equity)}
              sub={
                <span className="flex flex-wrap items-center gap-x-1.5">
                  <Change value={((v?.equity ?? bot.equity) / r.startCash - 1) * 100} />
                  {v?.live && <span className="text-text-2">if closed now</span>}
                </span>
              }
            />
            <Tile
              label={bot.open ? (v?.live ? "Open condor · now" : "Open condor") : "Last condor"}
              value={
                bot.open
                  ? v?.live
                    ? signed(v.unsettled)
                    : `${bot.open.contracts}× for ${usd0(bot.open.credit * 100 * bot.open.contracts)}`
                  : bot.trades[0]
                    ? signed(bot.trades[0].pnl!)
                    : "None yet"
              }
              sub={
                bot.open ? (
                  <span className="text-text-2">
                    {v?.live && `${bot.open.contracts}× for ${usd0(bot.open.credit * 100 * bot.open.contracts)} · `}
                    {strikes(bot.open)} · settles {fmtDate(bot.open.expiry)} at 1:00pm PT
                  </span>
                ) : bot.trades[0] ? (
                  <span className="text-text-2">
                    {fmtDate(bot.trades[0].expiry ?? bot.trades[0].date)} · {name} closed {bot.trades[0].close?.toFixed(2)}
                  </span>
                ) : (
                  <span className="text-text-2">Opens right after a market day&apos;s close</span>
                )
              }
            />
            {risk && r ? (
              <Tile
                label="Risk per trade"
                value={bot.bust ? "Bust" : pct(risk)}
                sub={
                  bot.bust ? (
                    <span className="text-down">Stopped {fmtDate(bot.bust)}</span>
                  ) : risk < r.riskPct! ? (
                    <span className="text-warn">
                      Brake on: {pct(below)} below the high · back to {pct(r.riskPct!)} once it recovers to{" "}
                      {usd0(peakEquity(bot) * (1 - r.brakeDrawdown!))}
                    </span>
                  ) : (
                    <span className="text-text-2">
                      A full loss costs {pct(risk)} of the account · {r.brakeDrawdown ? `drops to ${pct(r.brakeRiskPct!)} if it falls ${pct(r.brakeDrawdown)} from its high` : "no ladder"}
                    </span>
                  )
                }
              />
            ) : (
            <Tile
              label="Level"
              value={bot.bust ? "Bust" : `${(bot.open ? openLevel : level) + 1} of ${levels.length}`}
              sub={
                bot.bust ? (
                  <span className="text-down">Stopped {fmtDate(bot.bust)}</span>
                ) : (
                  <span className="text-text-2">
                    {bot.open
                      ? `Next: ${levels[0]}× after a win, ${afterLoss}× after a loss`
                      : `Next condor: ${levels[level]}×`}{" "}
                    · ladder {levels.join("·")}
                  </span>
                )
              }
            />
            )}
            <Tile
              label="Trades won"
              value={bot.trades.length ? `${wins} of ${bot.trades.length}` : "None yet"}
              sub={
                <span className="text-text-2">{worst < 0 ? `Biggest loss ${signed(worst)}` : bot.trades.length ? "No losses yet" : "None settled yet"}</span>
              }
            />
          </div>

          {last && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-border p-4">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">Last trade</h3>
                  <span className="text-xs text-text-2">S&amp;P 500 on {fmtMonthDay(last.expiry)}</span>
                </div>
                <CondorRange trade={last} rules={r} height={300} />
                <LastTradeStats trade={last} feePerLeg={r.feePerLeg} />
              </div>
              <div className="min-w-0 rounded-xl border border-border p-4">
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">Trade history</h3>
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    aria-expanded={showHistory}
                    aria-controls="condor-history"
                    className="text-sm font-medium text-accent"
                  >
                    {showHistory ? "Hide details" : `All ${bot.trades.length} in detail`}
                  </button>
                </div>
                <RecentTrades trades={bot.trades.slice(0, 8)} feePerLeg={r.feePerLeg} />
              </div>
            </div>
          )}

          {showHistory && <TradeHistory id="condor-history" bot={bot} positions={positions} name={name} />}

          {bot.note && !bot.open && <p className="mt-3 text-sm text-text-2">{bot.note}</p>}
          {bot.resimulated && (
            <p className="mt-3 text-xs text-muted">
              Trades through {fmtDate(bot.resimulated.through)} are replayed under the current rules, with option prices estimated from
              the VIX. The original rules&apos; {bot.resimulated.liveTrades} live trades had left {usd0(bot.resimulated.liveEquity)}.
            </p>
          )}

          {r.skipNews !== false && skips.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Won&apos;t hold a condor through:{" "}
              {skips.map((s) => `${fmtDate(s.date)} (${s.kinds.join(", ")})`).join(" · ")}
            </p>
          )}

          {bot.history.length >= 2 && (
            <div className="mt-6">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">Account, trade by trade</h3>
                <span className="flex gap-3 text-xs text-text-2" aria-hidden>
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-up" />Won</span>
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-down" />Lost</span>
                </span>
              </div>
              <FundChart
                history={bot.history}
                series={ACCOUNT_LINE}
                caption="Bot account value by day"
                fineAxis
                dotColor={(row) => (results.has(row.date) ? (results.get(row.date)! >= 0 ? "var(--up)" : "var(--down)") : undefined)}
              />
            </div>
          )}

          <details className="mt-4 text-xs text-muted">
            <summary className="cursor-pointer font-medium text-text-2">How the bot trades</summary>
            <p className="mt-2">
              Right after each market day&apos;s close (1:00pm PT) it settles the condor expiring today as a win or a loss, sets the next
              size{" "}
              {r.riskPct
                ? `so a full loss would cost ${pct(r.riskPct)} of the account (${pct(r.brakeRiskPct ?? r.riskPct)} while the account is ${pct(r.brakeDrawdown ?? 0)} or more below its high), so wins compound into bigger trades,`
                : `from the ladder (${levels.join(", ")} contracts: a loss moves up a level, any win goes back to level 1, and a loss on level ${levels.length} starts over),`}{" "}
              then sells a {name} iron condor expiring the next trading day with ${r.width} wings
              {r.evenMoney
                ? `, short strikes placed so it collects about ${(r.width * 50).toFixed(0)}`
                : `, short strikes at about ${Math.round(r.shortDelta * 100)} delta, far enough out that it wins most days`}
              . It skips a day if the condor pays under ${((r.minCredit ?? 0) * 100).toFixed(0)}
              {r.maxImpliedVol ? `, if the options price the market above ${Math.round(r.maxImpliedVol * 100)}% volatility` : ""}
              {r.maxDayMove ? `, the day after a move of more than ${(r.maxDayMove * 100).toFixed(1)}%` : ""}, or if a
              Fed decision, CPI or jobs report lands while it would be open. Fills use the quoted mid less ${r.slippage.toFixed(2)} per spread (Yahoo Finance quotes, which can be delayed), and
              each condor settles at the 1:00pm PT close. Starts with {usd0(r.startCash)}. Paper money only.
            </p>
          </details>
        </>
      )}
    </section>
  );
}

const points = (x: number) => `${Math.abs(Math.round(x))} pts`;
const whole = (x: number) => Math.round(x).toLocaleString("en-US");

/** How close the last trade came to losing (or how far past it went), and what it was paid. */
function LastTradeStats({ trade, feePerLeg }: { trade: BotTrade; feePerLeg: number }) {
  const { low, high } = winRange(trade, feePerLeg);
  const close = trade.close ?? trade.spot;
  const items = [
    [close <= high ? "Room above" : "Past the top", points(high - close)],
    [close >= low ? "Room below" : "Past the bottom", points(close - low)],
    ["Collected", usd0(trade.credit * 100 * trade.contracts)],
    ["Contracts", String(trade.contracts)],
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-y-2 rounded-xl bg-surface-2 py-2.5 text-center sm:grid-cols-4 sm:divide-x sm:divide-border">
      {items.map(([label, value]) => (
        <div key={label} className="px-2">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="num text-sm font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The newest trades in plain words: where the index closed, and where it had to. */
function RecentTrades({ trades, feePerLeg }: { trades: BotTrade[]; feePerLeg: number }) {
  return (
    <ul className="divide-y divide-border text-sm">
      {trades.map((t) => {
        const won = (t.pnl ?? 0) >= 0;
        const { low, high } = winRange(t, feePerLeg);
        return (
          <li key={t.date} className="flex items-center gap-3 py-2.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-semibold text-white" style={{ background: won ? "var(--tile-up)" : "var(--tile-down)" }} aria-label={won ? "Won" : "Lost"}>
              {won ? "+" : "−"}
            </span>
            <span className="num w-12 shrink-0">{fmtMonthDay(t.expiry)}</span>
            <span className="num min-w-0 flex-1 text-xs text-text-2 sm:text-sm">
              Closed {whole(t.close ?? 0)}, needed {whole(low)} to {whole(high)}
            </span>
            <span className={`num shrink-0 font-semibold ${won ? "text-up" : "text-down"}`}>{signed(t.pnl ?? 0)}</span>
          </li>
        );
      })}
    </ul>
  );
}

interface TileProps {
  label: string;
  value: string;
  sub: React.ReactNode;
}

function Tile({ label, value, sub }: TileProps) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-1 truncate text-lg font-semibold sm:text-xl">
        <RollingNumber value={value} />
      </div>
      <div className="mt-0.5 text-xs">{sub}</div>
    </div>
  );
}
