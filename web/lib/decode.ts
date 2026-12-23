import {
  ACTIONS,
  KINDS,
  ORDER_STATUSES,
  REASONS,
  SIDES,
  type Calendar,
  type HistoryEntry,
  type Order,
  type Payout,
  type Plan,
  type Policy,
} from "./types.ts";

export type Raw = Record<string, unknown>;

/** Reads a contract enum, which arrives as its number. */
function enumName<T extends string>(names: readonly T[], value: unknown, field: string): T {
  const name = names[Number(value)];
  if (typeof value !== "number" || name === undefined) {
    throw new Error(`The contract returned an unknown value for ${field}.`);
  }
  return name;
}

function big(value: unknown, field: string): string {
  if (typeof value !== "bigint") throw new Error(`The contract returned no ${field}.`);
  return value.toString();
}

function num(value: unknown, field: string): number {
  if (typeof value !== "bigint" && typeof value !== "number") {
    throw new Error(`The contract returned no ${field}.`);
  }
  return Number(value);
}

export function decodePlan(raw: Raw): Plan {
  return {
    action: enumName(ACTIONS, raw.action, "action"),
    reason: enumName(REASONS, raw.reason, "reason"),
    amount: big(raw.amount, "amount"),
    cash: big(raw.cash, "cash"),
    shares: big(raw.shares, "shares"),
    shareValue: big(raw.share_value, "share_value"),
    reserve: big(raw.reserve, "reserve"),
    pendingCashIn: big(raw.pending_cash_in, "pending_cash_in"),
    pendingSubscriptions: big(raw.pending_subscriptions, "pending_subscriptions"),
    frozen: raw.frozen === true,
    nextCutoff: num(raw.next_cutoff, "next_cutoff"),
    lockUntil: num(raw.lock_until, "lock_until"),
    shortPayout: raw.short_payout == null ? null : big(raw.short_payout, "short_payout"),
    shortAmount: big(raw.short_amount, "short_amount"),
  };
}

export function decodePolicy(raw: Raw): Policy {
  return {
    margin: big(raw.margin, "margin"),
    leadSecs: num(raw.lead_secs, "lead_secs"),
    minSweep: big(raw.min_sweep, "min_sweep"),
  };
}

export function decodeCalendar(raw: Raw): Calendar {
  return {
    epoch: num(raw.epoch, "epoch"),
    daySecs: num(raw.day_secs, "day_secs"),
    cutoffSecs: num(raw.cutoff_secs, "cutoff_secs"),
    settleDays: num(raw.settle_days, "settle_days"),
    closedMask: num(raw.closed_mask, "closed_mask"),
  };
}

export function decodePayout(raw: Raw): Payout {
  return {
    id: big(raw.id, "id"),
    payee: String(raw.payee),
    amount: big(raw.amount, "amount"),
    due: num(raw.due, "due"),
  };
}

export function decodeOrder(raw: Raw): Order {
  return {
    id: big(raw.id, "id"),
    side: enumName(SIDES, raw.side, "side"),
    amountIn: big(raw.amount_in, "amount_in"),
    amountOut: big(raw.amount_out, "amount_out"),
    dealingDay: num(raw.dealing_day, "dealing_day"),
    settlesAt: num(raw.settles_at, "settles_at"),
    status: enumName(ORDER_STATUSES, raw.status, "status"),
  };
}

export function decodeEntry(raw: Raw): HistoryEntry {
  return {
    at: num(raw.at, "at"),
    kind: enumName(KINDS, raw.kind, "kind"),
    amount: big(raw.amount, "amount"),
    id: big(raw.id, "id"),
    txHash: null,
  };
}
