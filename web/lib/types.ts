export const NAV_SCALE = 10_000_000n;
export const DECIMALS = 7;

/* Names are listed in the order of the contract's enum values. */
export const ACTIONS = ["Hold", "Subscribe", "Redeem"] as const;
export const REASONS = [
  "Covered",
  "Excess",
  "PayoutsDue",
  "BelowMinimum",
  "AwaitingShares",
  "NotAllowed",
  "OrdersFull",
  "Paused",
  "Holding",
] as const;
export const KINDS = [
  "Subscribed",
  "Redeemed",
  "SharesReceived",
  "CashReceived",
  "Refunded",
  "Paid",
  "PayoutAdded",
  "PayoutCancelled",
  "Withdrawn",
] as const;
export const SIDES = ["Subscribe", "Redeem"] as const;
export const ORDER_STATUSES = ["Pending", "Settled", "Refunded"] as const;

export type PlanAction = (typeof ACTIONS)[number];
export type PlanReason = (typeof REASONS)[number];
export type HistoryKind = (typeof KINDS)[number];
export type Side = (typeof SIDES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/* Amounts are decimal strings of 7-decimal integers, so they survive JSON. */

export interface Calendar {
  epoch: number;
  daySecs: number;
  cutoffSecs: number;
  settleDays: number;
  closedMask: number;
}

export interface Policy {
  margin: string;
  leadSecs: number;
  minSweep: string;
}

export interface Order {
  id: string;
  side: Side;
  amountIn: string;
  amountOut: string;
  dealingDay: number;
  settlesAt: number;
  status: OrderStatus;
}

export interface Payout {
  id: string;
  payee: string;
  amount: string;
  due: number;
}

export interface Plan {
  action: PlanAction;
  reason: PlanReason;
  amount: string;
  cash: string;
  shares: string;
  shareValue: string;
  reserve: string;
  pendingCashIn: string;
  pendingSubscriptions: string;
  /** The fund does not let the treasury hold shares right now. */
  frozen: boolean;
  nextCutoff: number;
  lockUntil: number;
  shortPayout: string | null;
  shortAmount: string;
}

export interface HistoryEntry {
  at: number;
  kind: HistoryKind;
  amount: string;
  /** Order or payout id. Zero for withdrawals. */
  id: string;
  txHash: string | null;
}

/** A fund desk and its assets on one network. */
export interface FundConfig {
  network: string;
  rpcUrl: string;
  passphrase: string;
  desk: string;
  cash: string;
  share: string;
  cashCode: string;
  shareCode: string;
  cashIssuer: string;
  shareIssuer: string;
  deskAdmin: string;
  /** Ekman's fee account, which pays network fees for owners. Unset where nothing is sponsored. */
  sponsor?: string;
  /** Accounts that can receive the test dollar, offered as payees. */
  payees?: { name: string; address: string }[];
}

export interface DeploymentConfig extends FundConfig {
  treasury: string;
  owner: string;
  deployedAt: string;
  /** `at` is the ledger time, in seconds. */
  transactions: { label: string; hash: string; at?: number }[];
}

export type Panel<T> =
  | { status: "ready"; data: T }
  | { status: "error"; error: string };

export interface Overview {
  plan: Plan;
  policy: Policy;
  paused: boolean;
  /** Off once the owner has taken everything out of the fund. */
  investing: boolean;
  calendar: Calendar;
  nav: string;
}

export interface TreasurySnapshot {
  source: "fixture" | "local" | "testnet" | "none";
  fetchedAt: number;
  actionsEnabled: boolean;
  treasury: string | null;
  /** Set for a treasury that a visitor opened. */
  owner?: string;
  payees?: { name: string; address: string }[];
  cashCode: string;
  shareCode: string;
  overview: Panel<Overview>;
  payouts: Panel<Payout[]>;
  openOrders: Panel<Order[]>;
  history: Panel<HistoryEntry[]>;
}
