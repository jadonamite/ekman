import { contract, StrKey } from "@stellar/stellar-sdk";
import { readClient } from "./clients.ts";
import { formatUnits, parseUnits } from "./format.ts";
import { fail } from "./refusals.ts";
import { testnetAnswers } from "./testnet.ts";
import type { FundConfig } from "./types.ts";
import { walletCash } from "./wallet.ts";

export function readAmount(input: unknown): bigint {
  try {
    return parseUnits(String(input ?? ""));
  } catch (err) {
    return fail((err as Error).message);
  }
}

/** Checks an address and that it can receive the test dollar. */
export async function readRecipient(cfg: FundConfig, input: unknown): Promise<string> {
  const address = typeof input === "string" ? input.trim() : "";
  if (!StrKey.isValidEd25519PublicKey(address) && !StrKey.isValidContract(address)) {
    fail("Enter a Stellar address that starts with G or C.");
  }
  let ready = false;
  try {
    const cash = await readClient(cfg, cfg.cash);
    ready = (await contract.Client.invoke(cash, "authorized", { id: address })).result === true;
  } catch (err) {
    // An outage says nothing about the address.
    if (!(await testnetAnswers(cfg.rpcUrl))) throw err;
    ready = false;
  }
  if (!ready) fail(`That address cannot receive ${cfg.cashCode} yet. It needs a trustline for the test USDC.`);
  return address;
}

/** Checks a new payout and returns the contract's arguments for it. */
export async function readPayout(cfg: FundConfig, body: Record<string, unknown>) {
  const minutes = Number(body.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 525_600) {
    fail("Enter how many minutes from now the payout should be due.");
  }
  const amount = readAmount(body.amount);
  const payee = await readRecipient(cfg, body.payee);
  return { payee, amount, due: BigInt(Math.floor(Date.now() / 1000) + minutes * 60) };
}

/** Checks an amount against the owner's wallet and returns the arguments that move it to the treasury. */
export async function readDeposit(cfg: FundConfig, body: Record<string, unknown>) {
  const amount = readAmount(body.amount);
  const held = (await walletCash(cfg, String(body.source))) ?? 0n;
  if (held === 0n) fail(`There is no ${cfg.cashCode} in your wallet yet.`);
  if (amount > held) fail(`Your wallet has ${formatUnits(held)} ${cfg.cashCode}. Enter that amount or less.`);
  return { from: String(body.source), to: String(body.treasury), amount };
}

export function readSwitch(input: unknown): boolean {
  if (typeof input !== "boolean") fail("Choose on or off.");
  return input as boolean;
}

/** The rules form: a safety margin and minimum move in dollars, and a lead time in minutes. */
export function readPolicy(body: Record<string, unknown>) {
  const minutes = Number(body.leadMinutes);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 525_600) fail("Enter the lead time in whole minutes.");
  const margin = String(body.margin ?? "").trim() === "0" ? 0n : readAmount(body.margin);
  return { policy: { margin, lead_secs: BigInt(minutes * 60), min_sweep: readAmount(body.minSweep) } };
}
