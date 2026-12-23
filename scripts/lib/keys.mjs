import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { DEMO_DIR, FRIENDBOT_URL } from "./config.mjs";

function keyFile(name) {
  return path.join(DEMO_DIR, name === "local" ? "keys.json" : `keys-${name}.json`);
}

export function newKeys(names) {
  return Object.fromEntries(names.map((name) => [name, Keypair.random()]));
}

/** Stores the keys of a deployment, readable by the current user only. */
export function saveKeys(name, keys) {
  const file = keyFile(name);
  const data = Object.fromEntries(
    Object.entries(keys).map(([role, key]) => [
      role,
      { publicKey: key.publicKey(), secret: key.secret() },
    ]),
  );
  fs.mkdirSync(DEMO_DIR, { recursive: true, mode: 0o700 });
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
}

export function loadKeys(name) {
  const file = keyFile(name);
  if (!fs.existsSync(file)) {
    throw new Error(`No keys for the "${name}" deployment in ${file}`);
  }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return Object.fromEntries(
    Object.entries(data).map(([role, entry]) => [
      role,
      Keypair.fromSecret(entry.secret),
    ]),
  );
}

const FAUCET_PAUSE_MS = 2_000;
let lastFaucetCall = 0;

/** Creates an account with test XLM from the testnet faucet, a few seconds apart. */
export async function fundWithFriendbot(publicKey) {
  let problem;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const wait = lastFaucetCall + FAUCET_PAUSE_MS * attempt ** 2 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const res = await fetch(`${FRIENDBOT_URL}?addr=${publicKey}`, {
        signal: AbortSignal.timeout(30_000),
      });
      const body = await res.text();
      if (res.ok || (res.status === 400 && /already/i.test(body))) return;
      problem = `HTTP ${res.status}: ${body.slice(0, 200)}`;
    } catch (err) {
      problem = err.message;
    } finally {
      lastFaucetCall = Date.now();
    }
  }
  throw new Error(
    `The testnet faucet (friendbot) refused to fund an account, so this run stops. Wait a few minutes and try again. ${problem}`,
  );
}
