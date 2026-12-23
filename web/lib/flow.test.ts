import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixtureSnapshot } from "./fixture.ts";
import { curve, flowAhead, flowSoFar, valueAt } from "./flow.ts";

const snap = fixtureSnapshot();
if (snap.overview.status !== "ready" || snap.history.status !== "ready" || snap.payouts.status !== "ready" || snap.openOrders.status !== "ready")
  throw new Error("sample data is not ready");
const overview = snap.overview.data;
const now = snap.fetchedAt;

describe("flow", () => {
  it("works the history back from today's balances", () => {
    const f = flowSoFar(snap.history.status === "ready" ? snap.history.data : [], overview, now)!;
    assert.equal(valueAt(f.cash, now), 68_450);
    assert.ok(Math.abs(f.cash.from - (68_450 + 10_000 + 16_250 - 16_400 + 28_400)) < 0.001);
    assert.equal(f.payouts.length, 1);
    assert.equal(flowSoFar([], overview, now), null);
  });

  it("projects the same balances as the chart", () => {
    const f = flowAhead({
      now,
      overview,
      payouts: snap.payouts.status === "ready" ? snap.payouts.data : [],
      orders: snap.openOrders.status === "ready" ? snap.openOrders.data : [],
    });
    assert.equal(f.cash.from, 68_450);
    assert.equal(f.payouts.length, 4);
    assert.ok(f.payouts.every((p) => p.missing === 0));
  });

  it("passes through every balance", () => {
    const s = { from: 10, steps: [{ t: 40, v: 80 }, { t: 60, v: 20 }] };
    const c = curve(s, (t) => t, (v) => v, 0, 100);
    assert.equal(c.yAt(0), 10);
    assert.equal(c.yAt(100), 20);
    assert.ok(Math.abs(c.yAt(50) - 80) < 0.5);
    assert.ok(Math.abs(c.yAt(40) - 45) < 0.5);
  });
});
