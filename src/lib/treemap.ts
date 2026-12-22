// A squarified treemap (Bruls, Huizing & van Wijk): fills a box with
// rectangles whose areas match their values, kept as square as possible.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Tile<T> = Rect & { item: T };

/** Lay `items` out in a `width` × `height` box, largest first. Items with no value are left out. */
export function treemap<T>(items: T[], value: (item: T) => number, width: number, height: number): Tile<T>[] {
  const sized = items.map((item) => ({ item, v: value(item) })).filter((i) => i.v > 0);
  const total = sized.reduce((sum, i) => sum + i.v, 0);
  if (!total || width <= 0 || height <= 0) return [];
  const queue = sized.map((i) => ({ item: i.item, area: (i.v / total) * width * height })).sort((a, b) => b.area - a.area);

  const out: Tile<T>[] = [];
  let [x, y, w, h] = [0, 0, width, height];
  // The least square tile in a row laid along a side of length `side`.
  const worst = (row: { area: number }[], side: number) => {
    const sum = row.reduce((s, i) => s + i.area, 0);
    return Math.max(...row.map((i) => Math.max((side * side * i.area) / (sum * sum), (sum * sum) / (side * side * i.area))));
  };

  while (queue.length) {
    const side = Math.min(w, h);
    const row = [queue.shift()!];
    while (queue.length && worst([...row, queue[0]], side) <= worst(row, side)) row.push(queue.shift()!);
    const depth = row.reduce((s, i) => s + i.area, 0) / side;
    let offset = 0;
    for (const { item, area } of row) {
      const length = area / depth;
      out.push(w <= h ? { item, x: x + offset, y, w: length, h: depth } : { item, x, y: y + offset, w: depth, h: length });
      offset += length;
    }
    if (w <= h) {
      y += depth;
      h -= depth;
    } else {
      x += depth;
      w -= depth;
    }
  }
  return out;
}
