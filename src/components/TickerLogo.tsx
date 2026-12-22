import { LOGOS } from "@/lib/logos";

const short = (ticker: string) => ticker.replace(/-.*$/, "");

/** A company's mark in the current text colour, or its ticker when there isn't one. */
export function TickerMark({ ticker, size }: { ticker: string; size: number }) {
  const logo = LOGOS[ticker];
  if (logo)
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className="shrink-0" aria-hidden>
        <path d={logo} />
      </svg>
    );
  const label = short(ticker);
  return (
    <span className="grid place-items-center font-bold leading-none tracking-tight" style={{ height: size, fontSize: size * (label.length > 3 ? 0.46 : 0.56) }} aria-hidden>
      {label}
    </span>
  );
}

/** The mark in a small rounded square, for list rows. */
export function TickerLogo({ ticker }: { ticker: string }) {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-surface-2">
      <TickerMark ticker={ticker} size={18} />
    </span>
  );
}
