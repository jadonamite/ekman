"use client";

import { FlowCard } from "@/components/treasury/flow-card";
import { flowAhead } from "@/lib/flow";
import type { ChartInput } from "@/lib/chart";

const DAY = 86_400;
const HOUR = 3_600;
const EPOCH = 1_735_689_600;
const units = (n: number) => (BigInt(n) * 10_000_000n).toString();
const payout = (id: number, amount: number, due: number) => ({ id: String(id), payee: "", amount: units(amount), due: EPOCH + due });

/** An invented schedule, run through the same rule as the contract. */
const EXAMPLE: ChartInput = {
  now: EPOCH + 9 * HOUR,
  days: 14,
  overview: {
    paused: false,
    nav: "10000000",
    calendar: { epoch: EPOCH, daySecs: DAY, cutoffSecs: 15 * HOUR, settleDays: 1, closedMask: 0 },
    policy: { margin: units(8_000), leadSecs: HOUR, minSweep: units(1_000) },
    plan: {
      action: "Subscribe",
      reason: "Excess",
      amount: "0",
      cash: units(96_000),
      shares: "0",
      shareValue: "0",
      reserve: "0",
      pendingCashIn: "0",
      pendingSubscriptions: "0",
      frozen: false,
      nextCutoff: 0,
      lockUntil: 0,
      shortPayout: null,
      shortAmount: "0",
    },
  },
  payouts: [
    payout(1, 24_000, 4 * DAY + 11 * HOUR),
    payout(2, 38_000, 8 * DAY + 14 * HOUR),
    payout(3, 18_000, 11 * DAY + 10 * HOUR),
  ],
  orders: [],
};

const FLOW = flowAhead(EXAMPLE);

export function ExampleChart() {
  return (
    <FlowCard
      flow={FLOW}
      zone="UTC"
      daySecs={DAY}
      title="Cash and fund"
      label="Payouts ahead"
      total="80,000"
      numberedDays
    />
  );
}
