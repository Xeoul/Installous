import type { BotTrade } from "./condor-bot";

/** The index levels a condor breaks even at: it makes money when the close lands between them. */
export function winRange(t: Pick<BotTrade, "putShort" | "callShort" | "credit">, feePerLeg: number): { low: number; high: number } {
  // What's left of the credit after fees on all four legs, in index points.
  const kept = t.credit - (4 * feePerLeg) / 100;
  return { low: t.putShort - kept, high: t.callShort + kept };
}
