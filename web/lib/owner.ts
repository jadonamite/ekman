"use client";

import { useEffect, useState } from "react";
import { OWNER_KEY } from "./consent-key";

export const canOpen = Boolean(process.env.NEXT_PUBLIC_EKMAN_SERVICE_URL);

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
  } catch {
    throw new Error("This browser is not letting the site save your key. Turn off private browsing and try again.");
  }
}

/** The saved owner, once the page has loaded. */
export function useOwner(): Owner | null {
  const [owner, setOwner] = useState<Owner | null>(null);
  useEffect(() => setOwner(read()), []);
  return owner?.treasury ? owner : null;
}

/** The network ran the transaction and rejected it, so nothing changed. */
class FailedOnNetwork extends Error {}

/** No answer came back, so asking again is safe. */
class Unreachable extends Error {}

async function post<T>(url: string, body: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Unreachable("Could not reach Ekman. Check your internet connection and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string; failed?: boolean; retry?: boolean };
  if (json.failed) throw new FailedOnNetwork(json.error);
  if (json.retry) throw new Unreachable(json.error);
  if (!res.ok) throw new Error(json.error ?? "That did not go through. Try again.");
  return json;
}

/** Asks the Varial extension for the visitor's address, on testnet. */
async function walletAddress(passphrase: string): Promise<string> {
  const varial = await import("@stellar/varial-sdk");
  const { isConnected } = await varial.isConnected();
  if (!isConnected) throw new Error("Varial is not installed in this browser. Install it, or use a test key instead.");
  const access = await varial.requestAccess();
  if (access.error || !access.address) throw new Error("Varial did not share an address. Approve the request and try again.");
  const network = await varial.getNetwork();
  if (network.networkPassphrase !== passphrase) throw new Error("Switch Varial to Test Net, then try again.");
  return access.address;
}

const TESTNET = "Test SDF Network ; September 2015";

const KEEP_ASKING_MS = 120_000;
const ASK_AGAIN_MS = 3_000;

/** Asks for the treasury until there is an answer. Asking twice never opens two. */
async function requestTreasury(owner: string): Promise<string> {
  const giveUp = Date.now() + KEEP_ASKING_MS;
  for (;;) {
    try {
      return (await post<{ id: string }>("/api/open", { owner })).id;
    } catch (err) {
      if (!(err instanceof Unreachable) || Date.now() > giveUp) throw err;
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
    }
  }
}

/** Opens a treasury owned by a new key kept in this browser, or by the visitor's wallet. */
export async function openTreasury(kind: "guest" | "wallet"): Promise<Owner> {
  let owner: Owner;
  if (kind === "wallet") {
    owner = { treasury: "", address: await walletAddress(TESTNET) };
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
  const id = await requestTreasury(owner.address);
  owner = { ...owner, treasury: id };
  save(owner);
  return owner;
}

/** Prepares an action, has the owner sign it, and sends it. */
async function signAndSend(owner: Owner, action: string, body: object): Promise<string> {
  const { xdr, passphrase } = await post<{ xdr: string; passphrase: string }>("/api/tx", {
    ...body,
    action,
    treasury: owner.treasury,
    source: owner.address,
  });
  let signed: string;
  if (owner.secret) {
    const { Keypair, Transaction } = await import("@stellar/stellar-sdk");
    const tx = new Transaction(xdr, TESTNET);
    tx.sign(Keypair.fromSecret(owner.secret));
    signed = tx.toXdr();
  } else {
    const varial = await import("@stellar/varial-sdk");
    const res = await varial.signTransaction(xdr, { networkPassphrase: passphrase, address: owner.address });
    if (res.error || !res.signedTxXdr) throw new Error("The transaction was not signed in Varial.");
    signed = res.signedTxXdr;
  }
  return (await post<{ hash: string }>("/api/tx/send", { xdr: signed, treasury: owner.treasury })).hash;
}

/**
 * Carries out an owner's action. If the treasury changed while the action was on its way, it is
 * prepared and signed once more.
 */
export async function act(owner: Owner, action: string, body: object): Promise<string> {
  return signAndSend(owner, action, body).catch((err) => {
    if (err instanceof FailedOnNetwork) return signAndSend(owner, action, body);
    throw err;
  });
}
