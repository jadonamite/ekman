import { setTimeout as delay } from "node:timers/promises";
import { parse } from "./lib/args.mjs";
import {
  defaultDeploymentName,
  deploymentPath,
  readDeploymentFile,
} from "./lib/deployment.mjs";
import { Keeper } from "./lib/keeper.mjs";
import { loadKeys } from "./lib/keys.mjs";
import { daysToLedgers, keepEntry, neverStored, readLifetimes } from "./lib/ttl.mjs";
import { connect } from "./lib/tx.mjs";

const POLL_MS = 5_000;
const MAX_BACKOFF_MS = 30_000;
const LIFETIME_CHECK_MS = 3_600_000;
const MIN_LIFE_DAYS = 1;
const EXTENDED_LIFE_DAYS = 2;

const { name = defaultDeploymentName(), once } = parse(
  `Usage: node scripts/keeper.mjs [--name local|testnet] [--once]

Prices the stand-in fund after each cut-off, sweeps the treasury around each
settlement and cut-off, and pays payouts when they fall due.
  --name  which deployment to run (default: local when it exists)
  --once  do what is due now, then exit; exit code 1 if anything failed`,
  { name: { type: "string" }, once: { type: "boolean", default: false } },
);

const log = (line) => console.log(`${new Date().toLocaleTimeString("en-GB")}  ${line}`);

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (stop.signal.aborted) process.exit(1);
    log("Stopping after the current step");
    stop.abort();
  });
}
const pause = (ms) => delay(ms, undefined, { signal: stop.signal }).catch(() => {});

let deployment;
let keys;
try {
  deployment = readDeploymentFile(deploymentPath(name));
  keys = loadKeys(name);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

/** Extends entries that are close to being archived. Failures are only logged. */
async function keepAlive() {
  try {
    const server = await connect(deployment.rpcUrl);
    const entries = await readLifetimes(server, deployment);
    for (const entry of entries) {
      if (stop.signal.aborted) return;
      if ((entry.left ?? 0) >= daysToLedgers(MIN_LIFE_DAYS)) continue;
      try {
        // The cash issuer is idle after setup, so this never delays the keeper's own account.
        const hashes = await keepEntry(
          server,
          keys.cashIssuer,
          entry,
          daysToLedgers(EXTENDED_LIFE_DAYS),
        );
        log(`Extended ${entry.label}: ${hashes.join(", ")}`);
      } catch (err) {
        if (neverStored(err)) continue;
        log(`Could not extend ${entry.label}: ${err.message.slice(0, 200)}`);
      }
    }
  } catch (err) {
    log(`Could not check entry lifetimes: ${err.message.slice(0, 200)}`);
  }
}

let keeper;
let upkeep = null;
let nextUpkeep = 0;
let failures = 0;
log(`Keeper for the "${name}" deployment, treasury ${deployment.treasury}`);
while (!stop.signal.aborted) {
  let ok = false;
  try {
    keeper ??= new Keeper(await connect(deployment.rpcUrl), deployment, keys, log);
    ok = await keeper.tick();
    failures = 0;
  } catch (err) {
    failures += 1;
    log(`Could not reach or read the network, trying again: ${err.message.slice(0, 300)}`);
  }
  if (once) {
    process.exitCode = ok ? 0 : 1;
    break;
  }
  if (!upkeep && Date.now() >= nextUpkeep) {
    nextUpkeep = Date.now() + LIFETIME_CHECK_MS;
    upkeep = keepAlive().finally(() => (upkeep = null));
  }
  await pause(Math.min(POLL_MS * 2 ** Math.min(failures, 4), MAX_BACKOFF_MS));
}
