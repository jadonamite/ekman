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

/** How strongly the top dot is lit when it stands for a quarter, half, three quarters or all of a dot. */
const PART = [0.3, 0.5, 0.7, 1];

/** Strengths of the dots for an amount, bottom up. The top dot is fainter when it is only part full. */
export function partDots(amount: number, per: number): number[] {
  const quarters = Math.ceil((amount / per) * 4 - 1e-6);
  if (!(amount > 0)) return [];
  const count = Math.max(1, Math.ceil(quarters / 4));
  return Array.from({ length: count }, (_, i) => PART[Math.min(4, Math.max(1, quarters - i * 4)) - 1]);
}

/**
 * One amount per column on the band's own scale. The missing part of a column is on top, in
 * critical and always at full strength. `per` is null when every column is empty.
 */
export function bandDots(
  columns: { amount: number; missing?: number }[],
  tone: string,
  rows: number,
  active: number | null,
): { dots: Dot[]; per: number | null } {
  const cols = columns.length;
  const dots: Dot[] = Array<Dot>(cols * rows).fill(null);
  const max = Math.max(...columns.map((c) => c.amount));
  if (!(max > 0)) return { dots, per: null };
  const per = dotValue(max, rows);
  columns.forEach(({ amount, missing = 0 }, c) => {
    const parts = partDots(amount, per);
    const met = parts.length - dotsFor(missing, per);
    parts.forEach((part, i) => {
      const short = i >= met;
      const full = short ? 1 : part;
      const strength = active !== null && active !== c ? Math.max(0.2, full * 0.4) : full;
      dots[(rows - 1 - i) * cols + c] = (short ? "critical" : tone) + (strength < 1 ? `/${strength.toFixed(2)}` : "");
    });
  });
  return { dots, per };
}
