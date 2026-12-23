import { DECIMALS, type HistoryKind, type Order, type Overview, type Payout } from "./types.ts";

const UNIT = 10n ** BigInt(DECIMALS);

/** Formats a 7-decimal integer, cutting extra decimals. */
export function formatUnits(raw: string | bigint, decimals = 2): string {
  const value = BigInt(raw);
  const abs = value < 0n ? -value : value;
  const whole = (abs / UNIT).toLocaleString("en-US");
  const frac = (abs % UNIT).toString().padStart(DECIMALS, "0").slice(0, decimals);
  return `${value < 0n ? "-" : ""}${whole}.${frac}`;
}

/** Reads "1,250.50" as a 7-decimal integer. */
export function parseUnits(input: string): bigint {
  const text = input.trim().replaceAll(",", "");
  if (!/^\d{1,18}(\.\d{1,7})?$/.test(text)) throw new Error("Enter an amount such as 1250.50.");
  const [whole, frac = ""] = text.split(".");
  const value = BigInt(whole) * UNIT + BigInt(frac.padEnd(DECIMALS, "0"));
  if (value === 0n) throw new Error("Enter an amount above zero.");
  return value;
}

export function shortAddress(address: string, ends = 5): string {
  return address.length > ends * 2 + 3 ? `${address.slice(0, ends)}...${address.slice(-ends)}` : address;
}

export function clockTime(t: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(t * 1000);
}

export function shortDate(t: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(t * 1000);
}

export function dateTime(t: number, timeZone: string): string {
  return `${shortDate(t, timeZone)}, ${clockTime(t, timeZone)}`;
}

/** The clock time alone when `t` falls on the same date as `now`. */
export function timeFrom(t: number, now: number, timeZone: string): string {
  return shortDate(t, timeZone) === shortDate(now, timeZone) ? clockTime(t, timeZone) : dateTime(t, timeZone);
}

export function zoneName(t: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }).formatToParts(t * 1000);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

export function relativeTime(t: number, now: number): string {
  const diff = Math.abs(t - now);
  const d = Math.floor(diff / 86_400);
  const h = Math.floor((diff % 86_400) / 3_600);
  const m = Math.floor((diff % 3_600) / 60);
  const span = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m` : "<1m";
  return t > now ? `in ${span}` : `${span} ago`;
}

export interface NextMove {
  headline: string;
  why: string;
}

/** Says what the treasury does next, and why, in plain words. */
export function describeNextMove(
  o: Overview,
  now: number,
  timeZone: string,
  orders: Order[] = [],
  payouts: Payout[] = []
): NextMove {
  const { plan, policy } = o;
  const by = timeFrom(plan.nextCutoff, now, timeZone);
  const lock = timeFrom(plan.lockUntil, now, timeZone);
  const keep = `Keep ${formatUnits(plan.cash)} in cash`;

  if (plan.reason !== "Paused") {
    const ready = orders.filter((order) => order.settlesAt <= now);
    if (ready.length > 0) {
      return {
        headline: ready.length === 1 ? `Settle order #${ready[0].id}` : `Settle ${ready.length} orders`,
        why: "The fund's settlement time has passed. The next sweep brings the result into the treasury.",
      };
    }
    const due = payouts.find((payout) => payout.due <= now);
    if (due && BigInt(due.amount) <= BigInt(plan.cash)) {
      return {
        headline: `Pay ${formatUnits(due.amount)} now`,
        why: `Payout #${due.id} is due and the cash is on hand.`,
      };
    }
  }

  switch (plan.reason) {
    case "Excess":
      return {
        headline: `Move ${formatUnits(plan.amount)} into the fund before ${by}`,
        why: `Cash moved now can be back by ${lock}. The ${formatUnits(plan.reserve)} that stays covers every payout due before then, plus the safety margin.`,
      };
    case "PayoutsDue":
      return {
        headline: `Redeem ${formatUnits(plan.amount)} shares before ${by}`,
        why: "Waiting for the cut-off after this one could bring the cash back too late for a payout.",
      };
    case "BelowMinimum":
      return {
        headline: keep,
        why: `The spare cash is under the ${formatUnits(policy.minSweep)} minimum for an order.`,
      };
    case "AwaitingShares":
      return BigInt(plan.pendingSubscriptions) > 0n
        ? {
            headline: "Wait for shares to settle",
            why: "Upcoming payouts need cash from the fund. The shares to redeem are still in an open order.",
          }
        : {
            headline: "Add cash to the treasury",
            why: "Payouts and the safety margin need more than the cash on hand, and there are no shares left to redeem.",
          };
    case "NotAllowed":
      return {
        headline: keep,
        why: "The fund is not letting this treasury hold shares, so no orders go out.",
      };
    case "OrdersFull":
      return {
        headline: "Wait for open orders to settle",
        why: "The treasury has reached its limit of open orders. The next one goes out when a slot is free.",
      };
    case "Paused":
      return {
        headline: "Paused by the owner",
        why: "Sweeps and payouts start again when the owner resumes the treasury.",
      };
    case "Covered":
      return {
        headline: keep,
        why:
          plan.shortPayout === null
            ? `Payouts are covered, and there is no spare cash to move before ${by}.`
            : "Everything the fund can return is already on its way back.",
      };
  }
}

export const HISTORY_TEXT: Record<HistoryKind, { label: string; unit: "cash" | "shares"; about: "Order" | "Payout" | null }> = {
  Subscribed: { label: "Moved into the fund", unit: "cash", about: "Order" },
  Redeemed: { label: "Shares sent to redeem", unit: "shares", about: "Order" },
  SharesReceived: { label: "Shares received", unit: "shares", about: "Order" },
  CashReceived: { label: "Cash received", unit: "cash", about: "Order" },
  Refunded: { label: "Order refunded", unit: "cash", about: "Order" },
  Paid: { label: "Payout sent", unit: "cash", about: "Payout" },
  PayoutAdded: { label: "Payout added", unit: "cash", about: "Payout" },
  PayoutCancelled: { label: "Payout cancelled", unit: "cash", about: "Payout" },
  Withdrawn: { label: "Withdrawn by the owner", unit: "cash", about: null },
};

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const txUrl = (hash: string) => `${EXPLORER}/tx/${encodeURIComponent(hash)}`;
export const contractUrl = (id: string) => `${EXPLORER}/contract/${encodeURIComponent(id)}`;
export const addressUrl = (address: string) =>
  address.startsWith("C") ? contractUrl(address) : `${EXPLORER}/account/${encodeURIComponent(address)}`;
