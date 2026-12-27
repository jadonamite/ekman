"use client";

import { useEffect, useState } from "react";
import { OWNER_KEY } from "./consent-key";
import { Failure, isWhy, unreachable, walletWhy } from "./failure";
import { NETWORK } from "./network";

/** The treasury this browser opened. `secret` is set only for a test key made here. */
export interface Owner {
  treasury: string;
  address: string;
  secret?: string;
}

function read(): Owner | null {
  try {
    const owner = JSON.parse(localStorage.getItem(OWNER_KEY) ?? "null") as Owner | null;
    return owner?.address ? owner : null;
  } catch {
    return null;
  }
}

function save(owner: Owner) {
  try {
    localStorage.setItem(OWNER_KEY, JSON.stringify(owner));
    dispatchEvent(new Event(OWNER_CHANGED));
  } catch {
    throw new Failure("storage");
  }
}

const OWNER_CHANGED = "ekman:owner";

/** The treasury this browser opened, if any. */
export const savedTreasury = () => read()?.treasury || null;

export function forgetOwner() {
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {
    // Nothing was saved.
  }
  dispatchEvent(new Event(OWNER_CHANGED));
}

/** The saved owner, once the page has loaded. */
export function useOwner(): Owner | null {
  const [owner, setOwner] = useState<Owner | null>(null);
  useEffect(() => {
    const look = () => setOwner(read());
    look();
    addEventListener(OWNER_CHANGED, look);
    // Another tab connected or disconnected.
    addEventListener("storage", look);
    return () => {
      removeEventListener(OWNER_CHANGED, look);
      removeEventListener("storage", look);
    };
  }, []);
  return owner?.treasury ? owner : null;
}

/** The network ran the transaction and rejected it, so nothing changed. */
class FailedOnNetwork extends Error {}

/** Reads a refusal from our own server. */
function refusal(json: { error?: string; why?: string }): Failure {
  if (isWhy(json.why)) return new Failure(json.why);
  return json.error ? new Failure("refused", json.error) : new Failure("site");
}

type Varial = typeof import("@stellar/varial-sdk");

/** Loads Varial's SDK and checks that the extension is there. */
async function findVarial(): Promise<Varial> {
  const varial = await import("@stellar/varial-sdk").catch(() => {
    throw unreachable();
  });
  if (!(await varial.isConnected()).isConnected) throw new Failure("missing");
  return varial;
}

async function checkNetwork(varial: Varial, passphrase: string) {
  const network = await varial.getNetwork();
  if (network.networkPassphrase && network.networkPassphrase !== passphrase) throw new Failure("network");
}

/** Asks the Varial extension for the visitor's address. */
async function walletAddress(passphrase: string): Promise<string> {
  const varial = await findVarial();
  const access = await varial.requestAccess();
  if (access.error || !access.address) {
    // Varial gives no address while it is locked, even to a site it already knows.
    const known = (await varial.isAllowed()).isAllowed;
    throw new Failure(walletWhy(access.error, !known || Boolean((await varial.getAddress()).address)));
  }
  await checkNetwork(varial, passphrase);
  return access.address;
}

async function walletSign(owner: Owner, xdr: string, passphrase: string): Promise<string> {
  const varial = await findVarial();
  await checkNetwork(varial, passphrase);
  const res = await varial.signTransaction(xdr, { networkPassphrase: passphrase, address: owner.address });
  if (res.error || !res.signedTxXdr) {
    throw new Failure(walletWhy(res.error, Boolean((await varial.getAddress()).address)));
  }
  if (res.signerAddress && res.signerAddress !== owner.address) throw new Failure("account");
  return res.signedTxXdr;
}

const KEEP_ASKING_MS = 120_000;
const ASK_AGAIN_MS = 3_000;
const LOOK_MS = 1_200;

export const OPENING_STEPS = ["create", "approve", "record"] as const;

export type Waiting = "offline" | "service" | "testnet";

export interface OpeningNews {
  /** The owner's address, once it is known. */
  address?: string;
  /** Index in OPENING_STEPS of the step the service is on. */
  step?: number;
  /** What is not answering, while the request is being repeated. Null once it answers. */
  waitingFor?: Waiting | null;
}

type Found = { id: string; at: number };
type Reply = { id?: string; at?: number; error?: string; why?: string; retry?: boolean } | null;

/** Asks once. The service never opens a second treasury for an owner; it returns the first. */
async function askOnce(owner: string): Promise<{ found?: Found; refused?: Failure; partial?: boolean; waitingFor: Waiting }> {
  let res: Response;
  try {
    res = await fetch("/api/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner }),
    });
  } catch {
    return { waitingFor: navigator.onLine === false ? "offline" : "service" };
  }
  const answer = (await res.json().catch(() => null)) as Reply;
  const waitingFor = answer?.why === "testnet" ? "testnet" : "service";
  if (res.ok && answer?.id) return { found: { id: answer.id, at: answer.at ?? Math.floor(Date.now() / 1000) }, waitingFor };
  // 502 means the testnet refused part of the way through. Other refusals come before any work.
  if (answer?.error && !answer.retry) return { refused: refusal(answer), partial: res.status === 502, waitingFor };
  return { waitingFor };
}

/** Whether the owner has a treasury: "done", a step still under way, null for none, or undefined if nobody answered. */
async function openingStep(owner: string): Promise<string | null | undefined> {
  const res = await fetch(`/api/open?owner=${owner}`).catch(() => null);
  if (!res?.ok) return undefined;
  const body = (await res.json().catch(() => null)) as { step?: string | null } | null;
  return body ? (body.step ?? null) : undefined;
}

/** Finds out how an opening ended. Asks for a treasury only when one exists or is on its way. */
async function settleOpening(owner: string, known?: Failure): Promise<Found> {
  const step = await openingStep(owner);
  if (step === null) throw known ?? new Failure("none");
  const found = step ? (await askOnce(owner)).found : undefined;
  if (found) return found;
  throw new Failure<Found>("unknown", "We lost contact before your treasury was confirmed. It may already be open.", () => settleOpening(owner));
}

/** Asks for the treasury until there is an answer. */
async function requestTreasury(owner: string, tell: (news: OpeningNews) => void): Promise<Found> {
  if (navigator.onLine === false) throw new Failure("offline");
  const giveUp = Date.now() + KEEP_ASKING_MS;
  for (;;) {
    const { found, refused, partial, waitingFor } = await askOnce(owner);
    if (found) return found;
    if (refused && !partial) throw refused;
    if (refused || Date.now() > giveUp) return settleOpening(owner, refused ?? new Failure(waitingFor));
    tell({ waitingFor });
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
  }
}

export interface Opened extends Owner {
  /** When the treasury was opened, in seconds. */
  at: number;
}

/** Opens a treasury owned by a new key kept in this browser, or by the visitor's wallet. */
export async function openTreasury(kind: "guest" | "wallet", tell: (news: OpeningNews) => void): Promise<Opened> {
  let owner: Owner;
  if (kind === "wallet") {
    owner = { treasury: "", address: await walletAddress(NETWORK.passphrase) };
  } else {
    const saved = read();
    if (saved?.secret) {
      owner = saved;
    } else {
      const { Keypair } = await import("@stellar/stellar-sdk");
      const key = Keypair.random();
      owner = { treasury: "", address: key.publicKey(), secret: key.secret() };
      // Saved before the treasury exists, so an interrupted opening can be continued.
      save(owner);
    }
  }
  tell({ address: owner.address, step: 0 });
  const keep = ({ id, at }: Found): Opened => {
    owner = { ...owner, treasury: id };
    save(owner);
    return { ...owner, at };
  };
  const look = setInterval(async () => {
    const step = await openingStep(owner.address);
    const index = OPENING_STEPS.findIndex((name) => name === step);
    if (index >= 0) tell({ step: index, waitingFor: null });
  }, LOOK_MS);
  try {
    return keep(await requestTreasury(owner.address, tell));
  } catch (err) {
    throw thenDo(err, keep);
  } finally {
    clearInterval(look);
  }
}

/** Carries `next` over to a later look at an unknown outcome. */
function thenDo<A, B>(err: unknown, next: (value: A) => B): unknown {
  if (!(err instanceof Failure) || !err.check) return err;
  const check = err.check as () => Promise<A>;
  return new Failure<B>("unknown", err.message, () =>
    check().then(next, (again) => {
      throw thenDo(again, next);
    }),
  );
}

export type Stage = "signing" | "sending" | "checking";

const SETTLE_MS = 110_000;
const SETTLE_AGAIN_MS = 8_000;

/** Looks a sent transaction up until the network has run it or can no longer accept it. */
async function settle(hash: string, expires: number, patience: number): Promise<string> {
  const giveUp = Date.now() + patience;
  while (Date.now() < giveUp) {
    const res = await fetch(`/api/tx/send?hash=${hash}&expires=${expires}`).catch(() => null);
    const { outcome } = ((await res?.json().catch(() => null)) ?? {}) as { outcome?: string };
    if (outcome === "done") return hash;
    if (outcome === "failed") throw new FailedOnNetwork();
    if (outcome === "expired") throw new Failure("expired");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Failure<string>("unknown", "We lost contact after sending this. It may already have gone through.", () =>
    settle(hash, expires, SETTLE_AGAIN_MS).catch((err) => {
      throw err instanceof FailedOnNetwork ? new Failure("rejected") : err;
    }),
  );
}

/** Signs a short text as the owner (SEP-53), for requests that are not transactions. Base64. */
export async function signText(owner: Owner, message: string): Promise<string> {
  const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  if (owner.secret) {
    const { Keypair } = await import("@stellar/stellar-sdk");
    return toBase64(Keypair.fromSecret(owner.secret).signMessage(message));
  }
  const varial = await findVarial();
  await checkNetwork(varial, NETWORK.passphrase);
  const res = await varial.signMessage(message, { networkPassphrase: NETWORK.passphrase, address: owner.address });
  if (res.error || !res.signedMessage) throw new Failure(walletWhy(res.error, Boolean((await varial.getAddress()).address)));
  if (res.signerAddress && res.signerAddress !== owner.address) throw new Failure("account");
  return typeof res.signedMessage === "string" ? res.signedMessage : toBase64(res.signedMessage);
}

/** Prepares an action, has the owner sign it, and sends it. */
async function signAndSend(owner: Owner, action: string, body: object, tell: (stage: Stage) => void): Promise<string> {
  const post = (url: string, data: object) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

  const prepared = await post("/api/tx", { ...body, action, treasury: owner.treasury, source: owner.address }).catch(() => {
    throw unreachable();
  });
  const ready = (await prepared.json().catch(() => ({}))) as { xdr?: string; passphrase?: string; sponsor?: string | null; error?: string; why?: string };
  if (!prepared.ok || !ready.xdr) throw refusal(ready);

  const { Keypair, Transaction } = await import("@stellar/stellar-sdk").catch(() => {
    throw unreachable();
  });
  let signed: string;
  if (owner.secret) {
    const tx = new Transaction(ready.xdr, NETWORK.passphrase);
    tx.sign(Keypair.fromSecret(owner.secret));
    signed = tx.toXdr();
  } else {
    tell("signing");
    signed = await walletSign(owner, ready.xdr, ready.passphrase ?? NETWORK.passphrase);
  }
  if (navigator.onLine === false) throw new Failure("offline");

  tell("sending");
  const tx = new Transaction(signed, NETWORK.passphrase);
  // With a fee account, the network sees the fee-bump around the action, so that is the hash to follow.
  const { feeBump } = await import("./fee-bump");
  const sent = ready.sponsor ? feeBump(tx, ready.sponsor, NETWORK.passphrase) : tx;
  const hash = Array.from(sent.hash(), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const res = await post("/api/tx/send", { xdr: signed, treasury: owner.treasury, sponsored: Boolean(ready.sponsor) }).catch(() => null);
  const answer = (await res?.json().catch(() => null)) as { hash?: string; error?: string; why?: string; failed?: boolean } | null;
  if (answer?.hash) return answer.hash;
  if (answer?.failed) throw new FailedOnNetwork();
  // Only these answers say for certain that the transaction was not taken.
  if (answer?.error && res && res.status !== 504) throw refusal(answer);
  tell("checking");
  return settle(hash, Number(tx.timeBounds?.maxTime ?? 0), SETTLE_MS);
}

/**
 * Carries out an owner's action. If the treasury changed while the action was on its way, it is
 * prepared and signed once more.
 */
export async function act(owner: Owner, action: string, body: object, tell: (stage: Stage) => void): Promise<string> {
  const once = () => signAndSend(owner, action, body, tell);
  try {
    return await once().catch((err) => {
      if (err instanceof FailedOnNetwork) return once();
      throw err;
    });
  } catch (err) {
    throw err instanceof FailedOnNetwork ? new Failure("rejected") : err;
  }
}

/** The dollars in the owner's wallet. Null when it has not accepted them, undefined when nobody answered. */
export async function readWallet(owner: string): Promise<string | null | undefined> {
  const res = await fetch(`/api/wallet?owner=${owner}`, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return undefined;
  return ((await res.json().catch(() => null)) as { cash?: string | null } | null)?.cash;
}

/** Finds out whether test dollars were sent. Never asks for them again. */
async function settleTestCash(owner: string): Promise<string> {
  const giveUp = Date.now() + SETTLE_AGAIN_MS;
  do {
    const res = await fetch(`/api/usdc?owner=${owner}`).catch(() => null);
    const found = res?.ok ? ((await res.json().catch(() => null)) as { sending?: boolean; hash?: string | null } | null) : null;
    if (found?.hash) return found.hash;
    if (found && !found.sending) throw new Failure("service");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  } while (Date.now() < giveUp);
  throw new Failure<string>("unknown", "We lost contact before the test USDC was confirmed. It may already be in your wallet.", () =>
    settleTestCash(owner),
  );
}

/** Puts test dollars in the owner's wallet. The wallet has to accept them first, which the owner signs. */
export async function getTestCash(owner: Owner, tell: (stage: Stage) => void): Promise<string> {
  if ((await readWallet(owner.address)) === null) await act(owner, "accept-usdc", {}, tell);
  tell("sending");
  const res = await fetch("/api/usdc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ owner: owner.address }),
  }).catch(() => null);
  const answer = (await res?.json().catch(() => null)) as { hash?: string; error?: string; why?: string; retry?: boolean } | null;
  if (answer?.hash) return answer.hash;
  if (answer?.error && !answer.retry) throw refusal(answer);
  tell("checking");
  return settleTestCash(owner.address);
}
