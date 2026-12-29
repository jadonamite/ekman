import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "./planner.ts";
import { NAV_SCALE } from "./types.ts";

const calendar = { epoch: 0, daySecs: 300, cutoffSecs: 180, settleDays: 1, closedMask: 0 };
const rules = { calendar, nav: NAV_SCALE, margin: 0n, leadSecs: 0, minSweep: 1n, allowed: true, paused: false, investing: false };

test("with investing off, spare cash stays and remaining shares are redeemed", () => {
  const cash = decide({ cash: 100n, shares: 0n, payouts: [], orders: [] }, rules, 10);
  assert.deepEqual([cash.action, cash.reason], ["Hold", "Holding"]);
  const shares = decide({ cash: 0n, shares: 50n, payouts: [], orders: [] }, rules, 10);
  assert.deepEqual([shares.action, shares.reason, shares.amount], ["Redeem", "Holding", 50n]);
});
