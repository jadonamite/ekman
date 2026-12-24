import { NETWORK } from "./network.ts";

/** Why something the visitor asked for did not finish. */
export type Why =
  | "offline"
  | "site"
  | "service"
  | "testnet"
  | "rejected"
  | "missing"
  | "locked"
  | "declined"
  | "network"
  | "account"
  | "wallet"
  | "storage"
  | "expired"
  | "none"
  | "unknown"
  /** Turned down for a reason the message explains, before anything was sent. */
  | "refused";

const TEXT: Record<Exclude<Why, "refused" | "unknown">, string> = {
  offline: "This device is offline. Reconnect to the internet, then try again.",
  site: "Ekman did not respond. Wait a minute, then try again.",
  service: "Our service did not respond. Wait a minute, then try again.",
  testnet: "Stellar's testnet is not responding. Wait a few minutes, then try again.",
  rejected: "Stellar's testnet rejected the transaction. Wait a few seconds, then try again.",
  missing: "Varial is not installed or is turned off in this browser. Turn it on, then reload this page.",
  locked: "Varial is locked. Unlock it with your password, then try again.",
  declined: "The request was declined or closed in Varial. To continue, try again and approve it.",
  network: `Varial is connected to another network. Switch it to ${NETWORK.name}, then try again.`,
  account: "Varial is connected to another account. Switch to the account that owns this treasury, then try again.",
  wallet: "Varial could not complete the request. Open Varial to check it, then try again.",
  storage: "This browser is not allowing the site to save your key. Turn off private browsing, then reload the page.",
  expired: "The network did not take the transaction in time, so nothing changed. You can try again.",
  none: "No treasury was opened for this account. You can try again.",
};

export class Failure<T = unknown> extends Error {
  why: Why;
  /** Set when the outcome is not known. Looks again, and never repeats the request itself. */
  check?: () => Promise<T>;
  constructor(why: Exclude<Why, "refused" | "unknown">);
  constructor(why: "refused", message: string);
  constructor(why: "unknown", message: string, check: () => Promise<T>);
  constructor(why: Why, message?: string, check?: () => Promise<T>) {
    super(message ?? TEXT[why as keyof typeof TEXT]);
    this.why = why;
    this.check = check;
  }
}

export const isWhy = (value: unknown): value is keyof typeof TEXT => typeof value === "string" && Object.hasOwn(TEXT, value);

/** What a request that got no answer at all says about the connection. */
export const unreachable = () => new Failure(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "site");

/** Reads the error Varial gives back. A closed window and a pressed Reject look the same. */
export function walletWhy(error: { code?: number; message?: string } | undefined, unlocked: boolean): "locked" | "declined" | "wallet" {
  if (!unlocked) return "locked";
  if (!error || error.code === -4 || /reject|declin|denied|cancel/i.test(error.message ?? "")) return "declined";
  return "wallet";
}
