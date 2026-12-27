"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card } from "@/components/Card";
import { TickerMark } from "@/components/TickerLogo";
import { stockHref } from "@/lib/client-data";
import { signedPct } from "@/lib/format";
import { MarketHours } from "@/lib/live/pricing";
import { useKeepStreaming, useLivePrice } from "@/lib/live/useLivePrice";
import type { Pick } from "@/lib/portfolio";
import { treemap, type Tile } from "@/lib/treemap";
import { useWidth } from "@/lib/useWidth";

export interface MapStock {
  ticker: string;
  name: string;
  /** Sets the tile's size. */
  size: number;
  /** Percent change: sets the tile's colour. */
  change: number | null;
}

/** Green for up, red for down, stronger the bigger the move (full strength at `full` percent). */
export function tileColor(change: number | null, full: number): string {
  if (change === null) return "var(--surface-2)";
  const side = change < 0 ? "down" : "up";
  const strength = Math.min(1, Math.abs(change) / full) ** 0.7;
  return `color-mix(in srgb, var(--tile-${side}) ${Math.round(strength * 100)}%, var(--tile-${side}-soft))`;
}

const GAP = 3;

interface TileProps {
  tile: Tile<MapStock>;
  full: number;
  what: string;
}

/**
 * A tile coloured by today's change, live while the market's open. Each one
 * listens for its own stock, so a tick recolours one tile and not the whole map.
 */
function LiveTile(props: TileProps) {
  const { ticker, change } = props.tile.item;
  const tick = useLivePrice(ticker);
  return <StockTile {...props} change={tick?.marketHours === MarketHours.Regular ? (tick.changePercent ?? change) : change} />;
}

function StockTile({ tile, full, what, change = tile.item.change }: TileProps & { change?: number | null }) {
  const { ticker, name } = tile.item;
  const w = tile.w - GAP;
  const h = tile.h - GAP;
  const side = Math.min(w, h);
  const text = change === null ? "—" : Math.abs(change) < 0.05 ? "0.0%" : signedPct(change, 1);
  return (
    <Link
      href={stockHref(ticker)}
      title={`${name} (${ticker}) ${text}`}
      aria-label={`${name}, ${text} ${what}`}
      className={`absolute flex flex-col items-center justify-center overflow-hidden rounded-[7px] leading-none transition-[background-color,filter] duration-500 hover:brightness-110 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${change === null ? "text-text" : "text-white"}`}
      style={{ left: tile.x, top: tile.y, width: w, height: h, gap: Math.max(3, side * 0.07), background: tileColor(change, full) }}
    >
      <TickerMark ticker={ticker} size={Math.max(18, Math.min(side * 0.42, w * 0.5, 72))} />
      {h > 40 && w > 40 && (
        <span className="num font-medium" style={{ fontSize: Math.max(11, Math.min(20, side * 0.17)) }}>
          {text}
        </span>
      )}
    </Link>
  );
}

/** Tiles sized by `size` and coloured by `change`, filling the width they're given. */
export function StockTiles({ stocks, height, full = 3, what = "today", live = false }: { stocks: MapStock[]; height: number; full?: number; what?: string; live?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const Tile = live ? LiveTile : StockTile;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {/* No width means not on screen: pages hold a phone and a desktop version, and only one shows. */}
      {width > 0 &&
        treemap(stocks, (s) => s.size, width + GAP, height + GAP).map((t) => <Tile key={t.item.ticker} tile={t} full={full} what={what} />)}
    </div>
  );
}

const SECTOR_NAMES: Record<string, string> = {
  Technology: "Tech",
  "Communication Services": "Media & internet",
  "Financial Services": "Banks & payments",
  "Consumer Cyclical": "Shopping & cars",
  "Consumer Defensive": "Everyday goods",
  Industrials: "Industry",
};
const LABEL = 22;

/** The same tiles, grouped under their sector's name. */
function SectorTiles({ stocks, sectors, height }: { stocks: MapStock[]; sectors: Record<string, string>; height: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const groups = new Map<string, MapStock[]>();
  for (const s of stocks) {
    const name = sectors[s.ticker];
    groups.set(name, [...(groups.get(name) ?? []), s]);
  }
  const boxes = width > 0 ? treemap([...groups], ([, g]) => g.reduce((sum, s) => sum + s.size, 0), width + 10, height + 8) : [];
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {boxes.map((b) => (
        <section key={b.item[0]} aria-label={b.item[0]} className="absolute" style={{ left: b.x, top: b.y, width: b.w - 10, height: b.h - 8 }}>
          <h3 className="truncate text-xs font-medium text-text-2" style={{ height: LABEL }}>
            {b.item[0]}
          </h3>
          <div className="relative">
            {treemap(b.item[1], (s) => s.size, b.w - 10 + GAP, b.h - 8 - LABEL + GAP).map((t) => (
              <LiveTile key={t.item.ticker} tile={t} full={3} what="today" />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <span className="num flex items-center gap-1.5 text-xs text-text-2" aria-hidden>
      −3%
      <span className="flex gap-1">
        {[-3, -1.5, -0.3, 0.3, 1.5, 3].map((c) => (
          <span key={c} className="h-3 w-4 rounded-[3px] sm:w-5" style={{ background: tileColor(c, 3) }} />
        ))}
      </span>
      +3%
    </span>
  );
}

const PHONE_COUNT = 22;

/** Every tracked stock: bigger company, bigger tile; green up and red down today, live while the market's open. */
export function MarketMap({ picks }: { picks: Pick[] | null }) {
  const [all, setAll] = useState(false);
  // Phones show the biggest first; the rest keep streaming, so "Show all" opens up to date.
  useKeepStreaming(picks?.map((p) => p.ticker) ?? []);
  const sectors = useMemo(
    () => Object.fromEntries((picks ?? []).map((p) => [p.ticker, SECTOR_NAMES[p.sector ?? ""] ?? p.sector ?? "Other"])),
    [picks],
  );
  const stocks: MapStock[] = (picks ?? [])
    .filter((p) => p.marketCap)
    .map((p) => ({
      ticker: p.ticker,
      name: p.name,
      // Softened, or the few trillion-dollar companies would crowd out the rest.
      size: p.marketCap! ** 0.62,
      change: p.changePercent,
    }))
    .sort((a, b) => b.size - a.size);

  return (
    <Card title="Market map" action={<Legend />}>
      {!picks ? (
        // On phones, the margin is the "Show all" button's place.
        <div className="mb-[34px] h-[400px] animate-pulse rounded-lg bg-surface-2 lg:mb-0 lg:h-[520px]" />
      ) : (
        <>
          <div className="hidden lg:block">
            <SectorTiles stocks={stocks} sectors={sectors} height={520} />
          </div>
          <div className="lg:hidden">
            <StockTiles live stocks={all ? stocks : stocks.slice(0, PHONE_COUNT)} height={all ? 720 : 400} />
            {stocks.length > PHONE_COUNT && (
              <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-3 w-full text-center text-sm font-medium text-accent">
                {all ? "Show the biggest" : `Show all ${stocks.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
