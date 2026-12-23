import { StrKey } from "@stellar/stellar-sdk";
import { readClient, view } from "./clients.ts";
import type { FundConfig } from "./types.ts";

/** Address of the service that opens treasuries and keeps them running. Unset when there is none. */
export const SERVICE_URL = (process.env.NEXT_PUBLIC_EKMAN_SERVICE_URL ?? "").replace(/\/+$/, "");

const KEEP_MS = 10 * 60_000;
let known: { at: number; fund: FundConfig } | null = null;

/** The hosted fund. The last answer is used while the service cannot be reached. */
export async function hostedFund(): Promise<FundConfig> {
  if (known && Date.now() - known.at < KEEP_MS) return known.fund;
  try {
    const res = await fetch(`${SERVICE_URL}/fund`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`The service answered ${res.status}`);
    known = { at: Date.now(), fund: (await res.json()) as FundConfig };
  } catch (err) {
    if (!known) throw err;
  }
  return known.fund;
}

export const isTreasuryId = (id: unknown): id is string => typeof id === "string" && StrKey.isValidContract(id);

const owners = new Map<string, string>();

/** The owner of a treasury that trades with the hosted fund, or null for any other contract. */
export async function hostedOwner(fund: FundConfig, id: string): Promise<string | null> {
  const seen = owners.get(id);
  if (seen) return seen;
  const config = await view<Record<string, unknown>>(await readClient(fund, id), "config");
  if (config?.desk !== fund.desk || config.cash !== fund.cash || typeof config.owner !== "string") return null;
  if (owners.size > 1_000) owners.clear();
  owners.set(id, config.owner);
  return config.owner;
}
