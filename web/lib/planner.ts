import { nextCutoff, settlementFor } from "./calendar.ts";
import { NAV_SCALE, type Calendar, type PlanAction, type PlanReason, type Side } from "./types.ts";

/* The treasury contract's buffer rule, used to project the days ahead. */

const MAX_ORDERS = 10;
const REDEEM_SLOTS = 4;

export interface OpenOrder {
  side: Side;
  amountIn: bigint;
  settlesAt: number;
}

export interface Owed {
  id: string;
  amount: bigint;
  due: number;
}

export interface Holdings {
  cash: bigint;
  shares: bigint;
  /** Unpaid payouts, earliest due first. */
  payouts: Owed[];
  orders: OpenOrder[];
}

export interface Rules {
  calendar: Calendar;
  nav: bigint;
  margin: bigint;
  leadSecs: number;
  minSweep: bigint;
  allowed: boolean;
  paused: boolean;
  /** Unset means investing. */
  investing?: boolean;
}

export interface Decision {
  action: PlanAction;
  reason: PlanReason;
  amount: bigint;
  reserve: bigint;
  pendingCashIn: bigint;
  pendingSubscriptions: bigint;
  nextCutoff: number;
  lockUntil: number;
  short: { id: string; amount: bigint } | null;
}

export const valueOf = (shares: bigint, nav: bigint) => (shares * nav) / NAV_SCALE;

const sharesFor = (cash: bigint, nav: bigint) => (cash * NAV_SCALE + nav - 1n) / nav;

const dueBy = (payouts: Owed[], time: number) =>
  payouts.reduce((sum, p) => (p.due <= time ? sum + p.amount : sum), 0n);

export function decide(h: Holdings, r: Rules, now: number): Decision {
  const { calendar: c, nav } = r;
  const cutoff = nextCutoff(c, now);
  const settlesIfNow = settlementFor(c, now);
  const lockUntil = settlementFor(c, settlesIfNow) + r.leadSecs;
  const late = settlementFor(c, cutoff) + r.leadSecs;

  let pendingCashIn = 0n;
  let pendingSubscriptions = 0n;
  const inflows = h.orders.map((o) => {
    const settles = Math.max(o.settlesAt, now);
    if (o.side === "Redeem") {
      const value = valueOf(o.amountIn, nav);
      pendingCashIn += value;
      return { at: settles, amount: value };
    }
    pendingSubscriptions += o.amountIn;
    return { at: r.allowed ? settlementFor(c, settles) : settles, amount: o.amountIn };
  });

  const reserve = dueBy(h.payouts, lockUntil) + r.margin;
  const need = dueBy(h.payouts, late) + r.margin - h.cash - pendingCashIn;
  const excess = h.cash - reserve;

  let action: PlanAction = "Hold";
  let reason: PlanReason = "Covered";
  let amount = 0n;
  if (r.paused) {
    reason = "Paused";
  } else if (r.investing === false) {
    reason = "Holding";
    if (h.shares > 0n && r.allowed && h.orders.length < MAX_ORDERS) {
      action = "Redeem";
      amount = h.shares;
    }
  } else if (need > 0n) {
    if (!r.allowed) reason = "NotAllowed";
    else if (h.shares === 0n) reason = "AwaitingShares";
    else if (h.orders.length >= MAX_ORDERS) reason = "OrdersFull";
    else {
      const wanted = sharesFor(need, nav);
      action = "Redeem";
      reason = "PayoutsDue";
      amount = wanted < h.shares ? wanted : h.shares;
    }
  } else if (excess > 0n) {
    if (excess < r.minSweep) reason = "BelowMinimum";
    else if (!r.allowed) reason = "NotAllowed";
    else if (h.orders.length >= MAX_ORDERS - REDEEM_SLOTS) reason = "OrdersFull";
    else {
      action = "Subscribe";
      reason = "Excess";
      amount = excess;
    }
  }

  let short: Decision["short"] = null;
  let owed = 0n;
  for (const p of h.payouts) {
    owed += p.amount;
    const due = Math.max(p.due, now);
    let available = h.cash;
    for (const f of inflows) if (f.at <= due) available += f.amount;
    if (r.allowed && settlesIfNow <= due) available += valueOf(h.shares, nav);
    if (owed > available) {
      short = { id: p.id, amount: owed - available };
      break;
    }
  }

  return { action, reason, amount, reserve, pendingCashIn, pendingSubscriptions, nextCutoff: cutoff, lockUntil, short };
}

/** Moves what a sweep would move. */
export function act(h: Holdings, r: Rules, now: number): Decision {
  const d = decide(h, r, now);
  if (d.action === "Hold") return d;
  if (d.action === "Subscribe") h.cash -= d.amount;
  else h.shares -= d.amount;
  h.orders.push({ side: d.action, amountIn: d.amount, settlesAt: settlementFor(r.calendar, now) });
  return d;
}

/** Completes the orders that are due by `now`. */
export function settle(h: Holdings, r: Rules, now: number): void {
  h.orders = h.orders.filter((o) => {
    if (o.settlesAt > now) return true;
    if (o.side === "Redeem") h.cash += valueOf(o.amountIn, r.nav);
    else if (r.allowed) h.shares += (o.amountIn * NAV_SCALE) / r.nav;
    else h.cash += o.amountIn;
    return false;
  });
}
