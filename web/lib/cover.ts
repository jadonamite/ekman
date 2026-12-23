import type { Dot } from "./dots.ts";
import type { Payout, Plan } from "./types.ts";

/** Where the money for one payout is now. The parts add up to its amount. */
export interface Cover {
  id: string;
  amount: bigint;
  cash: bigint;
  /** On its way back to cash. */
  returning: bigint;
  /** In the fund, or on its way in, and able to return in time. */
  fund: bigint;
  /** What the contract says will be missing on the due date. */
  short: bigint;
  /** Due after the short payout, where the contract's check stops. */
  unknown: bigint;
}

type Funds = Pick<Plan, "cash" | "pendingCashIn" | "pendingSubscriptions" | "frozen" | "shortPayout" | "shortAmount">;

const least = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Shares out the treasury's money in due order, soonest available first. The shortage is the
 * contract's own figure, because money in the fund can return too late for a payout.
 */
export function coverPayouts(payouts: Pick<Payout, "id" | "amount" | "due">[], plan: Funds): Cover[] {
  let cash = BigInt(plan.cash);
  // A frozen fund refunds subscriptions when they settle, and its shares cannot be redeemed.
  let returning = BigInt(plan.pendingCashIn) + (plan.frozen ? BigInt(plan.pendingSubscriptions) : 0n);
  let passed = false;

  return [...payouts]
    .sort((a, b) => a.due - b.due)
    .map((p) => {
      const amount = BigInt(p.amount);
      const cover: Cover = { id: p.id, amount, cash: 0n, returning: 0n, fund: 0n, short: 0n, unknown: 0n };
      if (passed) return { ...cover, unknown: amount };
      if (p.id === plan.shortPayout) {
        passed = true;
        cover.short = least(BigInt(plan.shortAmount), amount);
      }
      let left = amount - cover.short;
      cover.cash = least(cash, left);
      cash -= cover.cash;
      left -= cover.cash;
      // The contract counts what is left as met, so whatever is not returning is in the fund.
      cover.returning = plan.frozen ? left : least(returning, left);
      returning -= cover.returning;
      cover.fund = left - cover.returning;
      return cover;
    });
}

const TONES = [
  ["cash", "cash"],
  ["returning", "cash/0.4"],
  ["fund", "shares/0.5"],
  ["short", "critical"],
  ["unknown", null],
] as const;

/** One payout as a row of `count` dots. Every part above zero gets at least one dot. */
export function coverDots(cover: Cover, count: number): Dot[] {
  const parts = TONES.filter(([key]) => cover[key] > 0n).map(([key, tone]) => {
    const near = Number((cover[key] * BigInt(count) * 2n + cover.amount) / (cover.amount * 2n));
    return { tone, dots: Math.max(1, near) };
  });
  // Rounding differences go to the longest part.
  const longest = parts.reduce((a, b) => (b.dots > a.dots ? b : a));
  longest.dots += count - parts.reduce((sum, p) => sum + p.dots, 0);
  return parts.flatMap((p) => Array<Dot>(p.dots).fill(p.tone));
}
