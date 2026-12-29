import { settlementFor } from "./calendar.ts";
import { decide, valueOf, type Holdings, type Rules } from "./planner.ts";
import type { HistoryEntry, HistoryKind, Order, Payout, Plan, TreasurySnapshot } from "./types.ts";

const usd = (n: number) => BigInt(Math.round(n * 100)) * 100_000n;
const DAY = 86_400;
const HOUR = 3_600;

const PAYEES = [
  "GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H",
  "GABAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEJXA",
  "GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQHGPC",
  "GACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAJJHP",
];

/**
 * A made-up treasury at 2:15 PM UTC, 45 minutes before the cut-off. Served only when
 * EKMAN_FIXTURE=1. Its plan comes from the same rule the contract uses.
 */
export function fixtureSnapshot(scenario?: string | null): TreasurySnapshot {
  const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
  const now = today + 14 * HOUR + 15 * 60;
  const calendar = { epoch: today - 20 * DAY, daySecs: DAY, cutoffSecs: 15 * HOUR, settleDays: 1, closedMask: 0 };
  const paused = scenario === "paused";
  const empty = scenario === "empty";
  const short = scenario === "short";

  const rules: Rules = {
    calendar,
    nav: 10_142_000n,
    margin: usd(12_000),
    leadSecs: HOUR,
    minSweep: usd(1_000),
    allowed: scenario !== "frozen",
    paused,
  };

  const dues: [number, number][] = [
    [14_450, 1 * DAY + 11 * HOUR],
    [22_000, 5 * DAY + 14 * HOUR],
    [18_500, 9 * DAY + 10 * HOUR],
    [34_000, 12 * DAY + 16 * HOUR],
  ];
  const payouts: Payout[] = empty
    ? []
    : dues.map(([amount, offset], i) => ({
        id: String(41 + i),
        payee: PAYEES[i],
        amount: usd(amount).toString(),
        due: today + offset,
      }));

  const swept = today + 9 * HOUR + 10 * 60;
  const orders: Order[] =
    empty || short
      ? []
      : [
          {
            id: "19",
            side: "Subscribe",
            amountIn: usd(10_000).toString(),
            amountOut: "0",
            dealingDay: 20,
            settlesAt: settlementFor(calendar, swept),
            status: "Pending",
          },
        ];

  const holdings: Holdings = {
    cash: empty ? 0n : short ? usd(8_500) : usd(68_450),
    shares: empty ? 0n : short ? usd(2_000) : usd(142_000),
    payouts: payouts.map((p) => ({ id: p.id, amount: BigInt(p.amount), due: p.due })),
    orders: orders.map((o) => ({ side: o.side, amountIn: BigInt(o.amountIn), settlesAt: o.settlesAt })),
  };
  const d = decide(holdings, rules, now);
  const plan: Plan = {
    action: d.action,
    reason: d.reason,
    amount: d.amount.toString(),
    cash: holdings.cash.toString(),
    shares: holdings.shares.toString(),
    shareValue: valueOf(holdings.shares, rules.nav).toString(),
    reserve: d.reserve.toString(),
    pendingCashIn: d.pendingCashIn.toString(),
    pendingSubscriptions: d.pendingSubscriptions.toString(),
    frozen: !rules.allowed,
    nextCutoff: d.nextCutoff,
    lockUntil: d.lockUntil,
    shortPayout: d.short?.id ?? null,
    shortAmount: (d.short?.amount ?? 0n).toString(),
  };

  const entry = (at: number, kind: HistoryKind, amount: number, id: number): HistoryEntry => ({
    at,
    kind,
    amount: usd(amount).toString(),
    id: String(id),
    txHash: null,
  });
  const history = empty
    ? []
    : [
        entry(swept, "Subscribed", 10_000, 19),
        entry(today - DAY + 11 * HOUR, "Paid", 16_250, 40),
        entry(today - DAY + 60, "CashReceived", 16_400, 18),
        entry(today - 2 * DAY + 14 * HOUR, "Redeemed", 16_170.38, 18),
        entry(today - 3 * DAY + 60, "SharesReceived", 28_002.37, 17),
        entry(today - 4 * DAY + 13 * HOUR, "Subscribed", 28_400, 17),
        entry(today - 4 * DAY + 12 * HOUR, "PayoutAdded", 34_000, 44),
      ];

  if (scenario === "error") {
    const failed = { status: "error" as const, error: "The testnet RPC did not answer this read." };
    return {
      source: "fixture",
      fetchedAt: now,
      actionsEnabled: false,
      treasury: null,
      cashCode: "USDC",
      shareCode: "MMF",
      overview: failed,
      payouts: failed,
      openOrders: failed,
      history: failed,
    };
  }

  return {
    source: "fixture",
    fetchedAt: now,
    actionsEnabled: false,
    treasury: null,
    cashCode: "USDC",
    shareCode: "MMF",
    overview: {
      status: "ready",
      data: {
        plan,
        policy: { margin: rules.margin.toString(), leadSecs: rules.leadSecs, minSweep: rules.minSweep.toString() },
        paused,
        investing: true,
        calendar,
        nav: rules.nav.toString(),
      },
    },
    payouts: { status: "ready", data: payouts },
    openOrders: { status: "ready", data: orders },
    history: { status: "ready", data: history },
  };
}
