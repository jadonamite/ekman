import assert from "node:assert/strict";
import { test } from "node:test";
import { settlementFor } from "./calendar.ts";
import { coverDots, coverPayouts } from "./cover.ts";
import { decide, type OpenOrder } from "./planner.ts";
import { NAV_SCALE } from "./types.ts";

const HOUR = 3_600;
const DAY = 24 * HOUR;
const NOW = 10 * HOUR;
const calendar = { epoch: 0, daySecs: DAY, cutoffSecs: 15 * HOUR, settleDays: 1, closedMask: 0 };

/** Runs the contract's rule on a treasury, then shares its money out. */
function cover(
  t: { cash?: bigint; shares?: bigint; orders?: OpenOrder[]; frozen?: boolean },
  ...dues: [amount: bigint, due: number][]
) {
  const payouts = dues.map(([amount, due], i) => ({ id: String(i + 1), amount, due }));
  const cash = t.cash ?? 0n;
  const d = decide(
    { cash, shares: t.shares ?? 0n, payouts, orders: t.orders ?? [] },
    { calendar, nav: NAV_SCALE, margin: 0n, leadSecs: 0, minSweep: 1n, allowed: !t.frozen, paused: false },
    NOW
  );
  const rows = coverPayouts(
    payouts.map((p) => ({ ...p, amount: String(p.amount) })),
    {
      cash: String(cash),
      pendingCashIn: String(d.pendingCashIn),
      pendingSubscriptions: String(d.pendingSubscriptions),
      frozen: t.frozen ?? false,
      shortPayout: d.short?.id ?? null,
      shortAmount: String(d.short?.amount ?? 0n),
    }
  );
  for (const r of rows) assert.equal(r.cash + r.returning + r.fund + r.short + r.unknown, r.amount);
  return rows.map((r) => [r.cash, r.returning, r.fund, r.short, r.unknown].map(Number));
}

const order = (side: OpenOrder["side"], amountIn: bigint): OpenOrder => ({
  side,
  amountIn,
  settlesAt: settlementFor(calendar, NOW),
});

test("cash on hand covers a payout in full", () => {
  assert.deepEqual(cover({ cash: 100n, shares: 50n }, [100n, 2 * DAY]), [[100, 0, 0, 0, 0]]);
});

test("cash on its way back comes after cash on hand", () => {
  assert.deepEqual(cover({ cash: 60n, orders: [order("Redeem", 70n)] }, [100n, 2 * DAY]), [[60, 40, 0, 0, 0]]);
});

test("shares and pending subscriptions count as in the fund", () => {
  const t = { cash: 10n, shares: 50n, orders: [order("Subscribe", 40n)] };
  assert.deepEqual(cover(t, [100n, 5 * DAY]), [[10, 0, 90, 0, 0]]);
});

test("payouts share the cash in due order", () => {
  const t = { cash: 100n, shares: 200n, orders: [order("Redeem", 30n)] };
  assert.deepEqual(cover(t, [80n, 2 * DAY], [40n, 3 * DAY], [60n, 4 * DAY]), [
    [80, 0, 0, 0, 0],
    [20, 20, 0, 0, 0],
    [0, 10, 50, 0, 0],
  ]);
});

test("fund value that would return too late is short, and later payouts stay unknown", () => {
  assert.deepEqual(cover({ cash: 30n, shares: 500n }, [100n, 12 * HOUR], [50n, 5 * DAY]), [
    [30, 0, 0, 70, 0],
    [0, 0, 0, 0, 50],
  ]);
});

test("cash returning after the due date is short too", () => {
  assert.deepEqual(cover({ cash: 30n, orders: [order("Redeem", 500n)] }, [100n, 12 * HOUR]), [[30, 0, 0, 70, 0]]);
});

test("a frozen fund's shares cover nothing, but its refunds do", () => {
  assert.deepEqual(cover({ cash: 30n, shares: 500n, frozen: true }, [100n, 5 * DAY]), [[30, 0, 0, 70, 0]]);
  const t = { cash: 30n, shares: 500n, orders: [order("Subscribe", 20n)], frozen: true };
  assert.deepEqual(cover(t, [100n, 5 * DAY]), [[30, 20, 0, 50, 0]]);
});

test("a row always has the same number of dots, and a small shortage still shows", () => {
  const none = { id: "1", cash: 0n, returning: 0n, fund: 0n, short: 0n, unknown: 0n };
  const dots = coverDots({ ...none, amount: 1_000_000n, cash: 999_999n, short: 1n }, 40);
  assert.equal(dots.length, 40);
  assert.deepEqual(dots.slice(-2), ["cash", "critical"]);
  const even = coverDots({ ...none, amount: 3n, cash: 1n, returning: 1n, fund: 1n }, 40);
  assert.equal(even.length, 40);
  assert.deepEqual(coverDots({ ...none, amount: 5n, unknown: 5n }, 3), [null, null, null]);
});
