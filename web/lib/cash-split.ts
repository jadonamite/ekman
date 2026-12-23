import { dotsFor, dotValue, type Dot } from "./dots.ts";

export interface CashSplit {
  /** Cash on hand that the reserve asks for. */
  needed: bigint;
  /** Cash above the reserve. */
  spare: bigint;
  /** What the reserve still lacks. */
  missing: bigint;
}

export function splitCash(cash: bigint, reserve: bigint): CashSplit {
  const needed = cash < reserve ? cash : reserve;
  return { needed, spare: cash - needed, missing: reserve - needed };
}

/** Fills columns from the left: needed, then spare, then unlit dots for what is missing. */
export function splitDots(
  parts: { needed: number; spare: number; missing: number },
  cols: number,
  rows: number
): { dots: Dot[]; per: number } {
  // One cell is left free because each part rounds on its own.
  const per = dotValue(parts.needed + parts.spare + parts.missing, cols * rows - 1);
  const tones: Dot[] = [
    ...Array<Dot>(dotsFor(parts.needed, per)).fill("cash"),
    ...Array<Dot>(dotsFor(parts.spare, per)).fill("cash/0.4"),
    ...Array<Dot>(dotsFor(parts.missing, per)).fill(null),
  ];
  const dots: Dot[] = Array<Dot>(cols * rows).fill(undefined);
  tones.forEach((tone, i) => (dots[(i % rows) * cols + Math.floor(i / rows)] = tone));
  return { dots, per };
}
