import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextCutoff, settlementFor } from "./calendar.ts";
import { projectFundDays } from "./chart.ts";
import { decodeEntry, decodePlan } from "./decode.ts";
import { fixtureSnapshot } from "./fixture.ts";
import { formatUnits, parseUnits } from "./format.ts";
import { decide } from "./planner.ts";
import type { Calendar, Order, Overview, Payout } from "./types.ts";

const DAY = 86_400;
const HOUR = 3_600;
const EPOCH = 1_700_000_000;
const CAL: Calendar = { epoch: EPOCH, daySecs: DAY, cutoffSecs: 15 * HOUR, settleDays: 1, closedMask: 0 };
const usd = (n: number) => (BigInt(n) * 10_000_000n).toString();

function overview(cash: number, shares: number, extra: Partial<Overview["plan"]> = {}): Overview {
  return {
    policy: { margin: usd(1_000), leadSecs: HOUR, minSweep: usd(100) },
    paused: false,
  investing: true,
    calendar: CAL,
    nav: "10000000",
    plan: {
      action: "Hold",
      reason: "Covered",
      amount: "0",
      cash: usd(cash),
      shares: usd(shares),
      shareValue: usd(shares),
      reserve: usd(1_000),
      pendingCashIn: "0",
      pendingSubscriptions: "0",
      frozen: false,
      nextCutoff: 0,
      lockUntil: 0,
      shortPayout: null,
      shortAmount: "0",
      ...extra,
    },
  };
}

const payout = (id: number, amount: number, due: number): Payout => ({ id: String(id), payee: "G", amount: usd(amount), due });

describe("calendar", () => {
  it("moves an order at the cut-off to the next day", () => {
    const cutoff = EPOCH + 15 * HOUR;
    assert.equal(settlementFor(CAL, cutoff - 1), EPOCH + DAY);
    assert.equal(settlementFor(CAL, cutoff), EPOCH + 2 * DAY);
    assert.equal(nextCutoff(CAL, cutoff - 1), cutoff);
    assert.equal(nextCutoff(CAL, cutoff), cutoff + DAY);
  });

  it("skips closed days", () => {
    const cal = { ...CAL, closedMask: 1 << 1 };
    assert.equal(settlementFor(cal, EPOCH), EPOCH + 2 * DAY);
    assert.equal(nextCutoff(cal, EPOCH + 16 * HOUR), EPOCH + 2 * DAY + 15 * HOUR);
  });
});

describe("projection", () => {
  it("sweeps spare cash at the cut-off and brings it back in time", () => {
    const due = EPOCH + 6 * DAY + 12 * HOUR;
    const m = projectFundDays({ now: EPOCH + HOUR, overview: overview(50_000, 0), payouts: [payout(1, 30_000, due)], orders: [] });
    assert.equal(m.cutoffs.length, 14);
    assert.equal(m.points[0].cash, 50_000);
    assert.equal(m.points.find((p) => p.t > EPOCH + 15 * HOUR)?.cash, 1_000);
    assert.equal(m.payouts[0].missing, 0);
    assert.equal(m.payouts[0].before, 31_000);
    assert.equal(m.payouts[0].after, 1_000);
    assert.equal(m.min, 0);
  });

  it("shows what is missing when a payout cannot be met", () => {
    const m = projectFundDays({
      now: EPOCH + HOUR,
      overview: overview(20_000, 0),
      payouts: [payout(7, 60_000, EPOCH + 2 * DAY)],
      orders: [],
    });
    assert.equal(m.payouts[0].missing, 40_000);
    assert.equal(m.payouts[0].paidAt, null);
    assert.ok(m.min <= -40_000);
  });

  it("does not count frozen shares", () => {
    const input = { now: EPOCH + HOUR, payouts: [payout(1, 30_000, EPOCH + 5 * DAY)], orders: [] as Order[] };
    assert.equal(projectFundDays({ ...input, overview: overview(5_000, 90_000) }).payouts[0].missing, 0);
    assert.equal(projectFundDays({ ...input, overview: overview(5_000, 90_000, { frozen: true }) }).payouts[0].missing, 25_000);
  });

  it("agrees with the contract's shortfall rule on random schedules", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    let met = 0;
    let missed = 0;
    for (let i = 0; i < 600; i += 1) {
      const now = EPOCH + rand(DAY);
      const o = overview(rand(60_000), rand(60_000));
      const payouts = Array.from({ length: 1 + rand(5) }, (_, k) =>
        payout(k + 1, 1 + rand(30_000), now + 1 + rand(13 * DAY))
      ).sort((a, b) => a.due - b.due);
      const d = decide(
        {
          cash: BigInt(o.plan.cash),
          shares: BigInt(o.plan.shares),
          payouts: payouts.map((p) => ({ ...p, amount: BigInt(p.amount) })),
          orders: [],
        },
        { calendar: CAL, nav: 10_000_000n, margin: BigInt(o.policy.margin), leadSecs: HOUR, minSweep: BigInt(o.policy.minSweep), allowed: true, paused: false },
        now
      );
      const firstMissed = projectFundDays({ now, overview: o, payouts, orders: [] }).payouts.find((p) => p.missing > 0);
      if (d.short) missed += 1;
      else met += 1;
      assert.equal(firstMissed?.id ?? null, d.short?.id ?? null, `case ${i}`);
    }
    assert.ok(met > 100 && missed > 100);
  });
});

describe("decoding", () => {
  const raw = {
    action: 1, reason: 1, amount: 5n, cash: 1n, shares: 1n, share_value: 1n, reserve: 1n, pending_cash_in: 0n,
    pending_subscriptions: 0n, frozen: false, next_cutoff: 9n, lock_until: 9n, short_payout: null, short_amount: 0n,
  };
  it("names the numbers the contract returns", () => {
    const plan = decodePlan(raw);
    assert.equal(plan.action, "Subscribe");
    assert.equal(plan.reason, "Excess");
    assert.equal(plan.shortPayout, null);
    assert.equal(decodePlan({ ...raw, action: 2, reason: 2, short_payout: 7n }).shortPayout, "7");
    assert.equal(decodeEntry({ at: 1n, kind: 6, amount: 2n, id: 3n }).kind, "PayoutAdded");
  });
  it("rejects values it does not know", () => {
    assert.throws(() => decodePlan({ ...raw, action: 9 }));
    assert.throws(() => decodePlan({ ...raw, cash: undefined }));
  });
});

describe("amounts", () => {
  it("reads and writes 7-decimal integers", () => {
    assert.equal(parseUnits("1,250.5"), 12_505_000_000n);
    assert.equal(formatUnits("12505000000"), "1,250.50");
    assert.throws(() => parseUnits("0"));
    assert.throws(() => parseUnits("-5"));
  });
});

describe("sample data", () => {
  it("follows the contract's rule", () => {
    const s = fixtureSnapshot();
    assert.equal(s.overview.status === "ready" && s.overview.data.plan.amount, usd(42_000));
  });
});
