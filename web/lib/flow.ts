import { projectFundDays, type ChartInput } from "./chart.ts";
import type { HistoryEntry, Overview } from "./types.ts";

/** A balance that starts at `from` and jumps to `v` at each step. */
export interface Series {
  from: number;
  steps: { t: number; v: number }[];
}

export interface FlowMark {
  id: string;
  t: number;
  amount: number;
  /** Cash missing on the due date. Zero when the payout is met. */
  missing: number;
}

/** Cash and fund value over a period, with the payouts in it. */
export interface Flow {
  start: number;
  end: number;
  now: number;
  cash: Series;
  fund: Series;
  payouts: FlowMark[];
}

const units = (raw: string) => Number(BigInt(raw)) / 10_000_000;

/** The exact balance at a time. */
export function valueAt(s: Series, t: number): number {
  return s.steps.findLast((step) => step.t <= t)?.v ?? s.from;
}

export const highest = (s: Series) => Math.max(s.from, ...s.steps.map((step) => step.v));

/** What the current schedule leads to. */
export function flowAhead(input: ChartInput): Flow {
  const m = projectFundDays(input);
  const series = (key: "cash" | "fund"): Series => {
    const steps: Series["steps"] = [];
    let last = m.points[0][key];
    for (const p of m.points) {
      if (p[key] === last) continue;
      if (steps.at(-1)?.t === p.t) steps.pop();
      steps.push({ t: p.t, v: p[key] });
      last = p[key];
    }
    return { from: m.points[0][key], steps };
  };
  return {
    start: m.now,
    end: m.end,
    now: m.now,
    cash: series("cash"),
    fund: series("fund"),
    payouts: m.payouts.map(({ id, t, amount, missing }) => ({ id, t, amount, missing })),
  };
}

const CASH_CHANGE: Partial<Record<HistoryEntry["kind"], 1 | -1>> = {
  Subscribed: -1,
  CashReceived: 1,
  Refunded: 1,
  Paid: -1,
  Withdrawn: -1,
};
const SHARE_CHANGE: Partial<Record<HistoryEntry["kind"], 1 | -1>> = { SharesReceived: 1, Redeemed: -1 };

/**
 * What the contract's history says happened, worked back from today's balances. Fund shares
 * are valued at the current price. Returns null when no money has moved yet. A period with
 * no recent activity ends two fund days after the last move.
 */
export function flowSoFar(history: HistoryEntry[], overview: Overview, now: number): Flow | null {
  const nav = Number(BigInt(overview.nav)) / 10_000_000;
  const moves = history.filter((e) => CASH_CHANGE[e.kind] || SHARE_CHANGE[e.kind]).sort((a, b) => a.at - b.at);
  if (moves.length === 0) return null;

  const back = (change: typeof CASH_CHANGE, today: number, price: number): Series => {
    const steps: Series["steps"] = [];
    let v = today;
    for (const e of [...moves].reverse()) {
      const sign = change[e.kind];
      if (!sign) continue;
      if (steps[0]?.t !== e.at) steps.unshift({ t: e.at, v });
      v = Math.max(0, v - sign * units(e.amount) * price);
    }
    return { from: v, steps };
  };

  const day = overview.calendar.daySecs;
  const first = moves[0].at;
  const last = moves[moves.length - 1].at;
  return {
    start: first - day / 2,
    end: Math.min(now, last + 2 * day),
    now,
    cash: back(CASH_CHANGE, units(overview.plan.cash), 1),
    fund: back(SHARE_CHANGE, units(overview.plan.shareValue), nav),
    payouts: moves.filter((e) => e.kind === "Paid").map((e) => ({ id: e.id, t: e.at, amount: units(e.amount), missing: 0 })),
  };
}

export interface Curve {
  /** SVG path of the line, left to right. */
  line: string;
  /** Height of the drawn line at a horizontal position. */
  yAt: (px: number) => number;
}

/**
 * Draws a series as one flowing line. It reaches every balance, and eases from one to the
 * next around the moment of the change, over at most `ease` pixels each side.
 */
export function curve(s: Series, x: (t: number) => number, y: (v: number) => number, left: number, right: number, ease = 40): Curve {
  const steps = s.steps.map((step) => ({ px: x(step.t), y: y(step.v) })).filter((p) => p.px >= left && p.px <= right);
  const bends: { a: number; b: number; m: number; y0: number; y1: number }[] = [];
  let level = y(s.from);
  let line = `M${left.toFixed(1)},${level.toFixed(1)}`;
  steps.forEach((p, i) => {
    const before = i === 0 ? (p.px - left) * 2 : p.px - steps[i - 1].px;
    const after = i === steps.length - 1 ? (right - p.px) * 2 : steps[i + 1].px - p.px;
    const half = Math.max(0.5, Math.min(ease, before * 0.48, after * 0.48));
    const bend = { a: p.px - half, b: p.px + half, m: p.px, y0: level, y1: p.y };
    bends.push(bend);
    line += `L${bend.a.toFixed(1)},${level.toFixed(1)}C${p.px.toFixed(1)},${level.toFixed(1)} ${p.px.toFixed(1)},${p.y.toFixed(1)} ${bend.b.toFixed(1)},${p.y.toFixed(1)}`;
    level = p.y;
  });
  line += `L${right.toFixed(1)},${level.toFixed(1)}`;

  const yAt = (px: number) => {
    const bend = bends.find((b) => px < b.b);
    if (!bend) return level;
    if (px <= bend.a) return bend.y0;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const u = (lo + hi) / 2;
      const at = bend.a * (1 - u) ** 3 + 3 * bend.m * u * (1 - u) + bend.b * u ** 3;
      if (at < px) lo = u;
      else hi = u;
    }
    return bend.y0 + (bend.y1 - bend.y0) * (3 * lo ** 2 - 2 * lo ** 3);
  };
  return { line, yAt };
}
