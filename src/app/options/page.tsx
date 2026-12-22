import { CondorBot } from "@/components/CondorBot";

export default function OptionsLab() {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">Options Lab</h1>
          <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs font-medium text-text-2">Paper money</span>
        </div>
        <p className="mt-1 max-w-5xl text-text-2">
          A bot that bets the S&P 500 stays inside a range until the next close (an SPX iron condor). Inside, it keeps the money.
          Outside, it loses. A full loss costs 30% of the account, or 15% while it&apos;s 25% or more below its high.
        </p>
      </div>

      <CondorBot />
    </div>
  );
}
