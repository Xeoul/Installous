import { describe, expect, it } from "vitest";
import { pnlAt } from "@/lib/condor-bot";
import { winRange } from "@/lib/condor-range";
import { treemap } from "@/lib/treemap";

describe("treemap", () => {
  const values = [60, 5, 30, 1, 12, 0, 8];
  const tiles = treemap(values, (v) => v, 300, 200);

  it("gives each item an area in proportion to its value", () => {
    const total = values.reduce((a, b) => a + b, 0);
    for (const t of tiles) expect(t.w * t.h).toBeCloseTo((t.item / total) * 300 * 200, 6);
  });

  it("stays in the box, without overlaps, and skips items worth nothing", () => {
    expect(tiles).toHaveLength(6);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(300 + 1e-6);
      expect(t.y + t.h).toBeLessThanOrEqual(200 + 1e-6);
    }
    tiles.forEach((a, i) =>
      tiles.slice(i + 1).forEach((b) => {
        const over = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6;
        expect(over).toBe(false);
      }),
    );
  });

  it("is empty before the box is measured", () => {
    expect(treemap(values, (v) => v, 0, 200)).toEqual([]);
    expect(treemap([], (v: number) => v, 300, 200)).toEqual([]);
  });
});

describe("winRange", () => {
  it("turns at the closes where the condor's result changes sign", () => {
    const t = { putLong: 7230, putShort: 7260, callShort: 7425, callLong: 7455, credit: 2.13, contracts: 1 };
    const { low, high } = winRange(t, 0.65);
    expect(pnlAt(t, low, 0.65)).toBeCloseTo(0, 2);
    expect(pnlAt(t, high, 0.65)).toBeCloseTo(0, 2);
    expect(pnlAt(t, high - 1, 0.65)).toBeGreaterThan(0);
    expect(pnlAt(t, low - 1, 0.65)).toBeLessThan(0);
  });
});
