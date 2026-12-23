import { valueAt, type Flow } from "./flow.ts";

/** A dot's colour and strength, such as "cash" or "cash/0.4". Null is unlit, undefined is not drawn. */
export type Dot = string | null | undefined;

const GLYPHS: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  ",": ["00", "00", "00", "00", "00", "01", "10"],
  ".": ["0", "0", "0", "0", "0", "0", "1"],
  ":": ["0", "0", "1", "0", "1", "0", "0"],
};
export const GLYPH_ROWS = 7;

/** Lays text out on a dot grid, at least `minCols` wide. Characters without a glyph are skipped. */
export function textDots(text: string, tone = "ink", minCols = 0): { cols: number; dots: Dot[] } {
  const glyphs = [...text].flatMap((c) => (GLYPHS[c] ? [GLYPHS[c]] : []));
  const width = glyphs.reduce((sum, g) => sum + g[0].length + 1, 0) - 1;
  const cols = Math.max(width, minCols, 1);
  const dots: Dot[] = Array<Dot>(cols * GLYPH_ROWS).fill(null);
  let left = 0;
  for (const glyph of glyphs) {
    glyph.forEach((row, r) => [...row].forEach((on, c) => on === "1" && (dots[r * cols + left + c] = tone)));
    left += glyph[0].length + 1;
  }
  return { cols, dots };
}

/** The smallest round amount that fits `max` into `count` dots. */
export function dotValue(max: number, count: number): number {
  if (!(max > 0)) return 1;
  const least = max / count;
  const power = 10 ** Math.floor(Math.log10(least));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => n * power).find((v) => v >= least * (1 - 1e-9)) ?? 10 * power;
}

/** Dots for an amount. Anything above zero shows at least one. */
export const dotsFor = (amount: number, per: number) => (amount <= 0 ? 0 : Math.max(1, Math.round(amount / per)));

export interface Bucket {
  from: number;
  to: number;
  cash: number;
  fund: number;
  payouts: Flow["payouts"];
}

/** Balances at the end of each of `count` equal stretches of the period. */
export function buckets(flow: Flow, count: number): Bucket[] {
  const step = (flow.end - flow.start) / count;
  return Array.from({ length: count }, (_, i) => {
    const from = flow.start + i * step;
    const to = i === count - 1 ? flow.end : from + step;
    return {
      from,
      to,
      cash: valueAt(flow.cash, to),
      fund: valueAt(flow.fund, to),
      payouts: flow.payouts.filter((p) => p.t > from && p.t <= to),
    };
  });
}

/** Stacked columns, cash below and fund shares on top. The first row marks payouts. */
export function stackDots(list: Bucket[], rows: number, active: number | null): { dots: Dot[]; per: number } {
  const cols = list.length;
  const per = dotValue(Math.max(...list.map((b) => b.cash + b.fund)), rows - 3);
  const dots: Dot[] = Array<Dot>(cols * rows).fill(null);
  list.forEach((b, c) => {
    const dim = active !== null && active !== c ? "/0.35" : "";
    const cash = dotsFor(b.cash, per);
    const total = Math.min(rows - 1, cash + dotsFor(b.fund, per));
    for (let i = 0; i < total; i++) dots[(rows - 1 - i) * cols + c] = (i < cash ? "cash" : "shares") + dim;
    dots[c] = b.payouts.length ? (b.payouts.some((p) => p.missing > 0) ? "critical" : "ink") : undefined;
  });
  return { dots, per };
}
