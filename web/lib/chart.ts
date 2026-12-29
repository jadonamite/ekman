import { dayStart, fundDay, isOpenDay } from "./calendar.ts";
import { act, decide, settle, valueOf, type Holdings, type Rules } from "./planner.ts";
import type { Order, Overview, Payout } from "./types.ts";

export interface ChartPoint {
  t: number;
  cash: number;
  /** Value of the fund shares held, at the current price. */
  fund: number;
  reserve: number;
}

export interface ChartPayout {
  id: string;
  t: number;
  due: number;
  amount: number;
  /** Cash before and after the payment. Equal when it could not be made. */
  before: number;
  after: number;
  /** Cash missing on the due date. Zero when the payout is met. */
  missing: number;
  /** When a late payout is finally paid. Null while it stays unpaid. */
  paidAt: number | null;
}

export interface ChartModel {
  start: number;
  end: number;
  now: number;
  points: ChartPoint[];
  cutoffs: number[];
  dayStarts: number[];
  payouts: ChartPayout[];
  min: number;
  max: number;
  ticks: number[];
}

export interface ChartInput {
  now: number;
  overview: Overview;
  payouts: Payout[];
  orders: Order[];
  days?: number;
}

const units = (v: bigint) => Number(v) / 10_000_000;

function tickStep(span: number): number {
  const rough = span / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / pow;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * pow;
}

/**
 * Projects cash and the reserve across the coming fund days. It assumes a sweep just before
 * each cut-off and on each due date, orders that settle on time, and a flat share price.
 * A paused treasury is projected as if it resumed now.
 */
export function projectFundDays(input: ChartInput): ChartModel {
  const { now, overview } = input;
  const { calendar: c, plan, policy } = overview;
  const days = input.days ?? 14;
  const rules: Rules = {
    calendar: c,
    nav: BigInt(overview.nav),
    margin: BigInt(policy.margin),
    leadSecs: policy.leadSecs,
    minSweep: BigInt(policy.minSweep),
    allowed: !plan.frozen,
    paused: false,
    investing: overview.investing,
  };
  const h: Holdings = {
    cash: BigInt(plan.cash),
    shares: BigInt(plan.shares),
    payouts: input.payouts
      .map((p) => ({ id: p.id, amount: BigInt(p.amount), due: p.due }))
      .sort((a, b) => a.due - b.due),
    orders: input.orders
      .filter((o) => o.status === "Pending")
      .map((o) => ({ side: o.side, amountIn: BigInt(o.amountIn), settlesAt: o.settlesAt })),
  };

  const first = fundDay(c, now);
  const start = dayStart(c, first);
  const end = dayStart(c, first + days);
  const dayStarts = Array.from({ length: days + 1 }, (_, i) => dayStart(c, first + i));
  const cutoffs = dayStarts
    .slice(0, days)
    .filter((_, i) => isOpenDay(c, first + i))
    .map((t) => t + c.cutoffSecs);

  const sweeps = new Set(cutoffs.map((t) => t - 1));
  const times = new Set<number>([...dayStarts, ...cutoffs, ...sweeps]);
  for (const p of h.payouts) times.add(p.due);
  for (const o of h.orders) times.add(o.settlesAt);
  const steps = [...times].filter((t) => t > now && t < end).sort((a, b) => a - b);

  const points: ChartPoint[] = [];
  const marks = new Map<string, ChartPayout>();
  let reserve = decide(h, rules, now).reserve;
  let cash = h.cash;
  let fund = valueOf(h.shares, rules.nav);
  const mark = (t: number) => {
    points.push({ t, cash: units(cash), fund: units(fund), reserve: units(reserve) });
    cash = h.cash;
    fund = valueOf(h.shares, rules.nav);
    reserve = decide(h, rules, t).reserve;
    points.push({ t, cash: units(cash), fund: units(fund), reserve: units(reserve) });
  };

  const step = (t: number) => {
    const hadDue = h.payouts.some((p) => p.due <= t);
    settle(h, rules, t);
    if (sweeps.has(t) || hadDue) act(h, rules, t);
    if (hadDue) {
      h.payouts = h.payouts.filter((p) => {
        if (p.due > t) return true;
        const seen = marks.get(p.id);
        if (h.cash < p.amount) {
          if (!seen) {
            marks.set(p.id, {
              id: p.id,
              t,
              due: p.due,
              amount: units(p.amount),
              before: units(h.cash),
              after: units(h.cash),
              missing: units(p.amount - h.cash),
              paidAt: null,
            });
          }
          return true;
        }
        const before = h.cash;
        h.cash -= p.amount;
        if (seen) seen.paidAt = t;
        else {
          marks.set(p.id, {
            id: p.id,
            t,
            due: p.due,
            amount: units(p.amount),
            before: units(before),
            after: units(h.cash),
            missing: 0,
            paidAt: t,
          });
        }
        return false;
      });
    }
    mark(t);
  };

  points.push({ t: now, cash: units(cash), fund: units(fund), reserve: units(reserve) });
  if (h.payouts.some((p) => p.due <= now)) step(now);
  for (const t of steps) step(t);
  points.push({ t: end, cash: units(cash), fund: units(fund), reserve: units(reserve) });

  const payouts = [...marks.values()];
  const low = Math.min(0, ...payouts.map((p) => 0 - p.missing));
  const high = Math.max(1, ...points.flatMap((p) => [p.cash, p.reserve]), ...payouts.map((p) => p.before));
  const gap = tickStep(high - low);
  const min = Math.floor(low / gap) * gap;
  const max = Math.ceil(high / gap) * gap;
  const ticks = Array.from({ length: Math.round((max - min) / gap) + 1 }, (_, i) => min + i * gap);

  return { start, end, now, points, cutoffs, dayStarts, payouts, min, max, ticks };
}
