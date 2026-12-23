import path from "node:path";
import { StrKey } from "@stellar/stellar-sdk";
import { parse } from "./lib/args.mjs";
import { HORIZON_URL, PASSPHRASE, ROOT_DIR } from "./lib/config.mjs";
import { readDeploymentFile } from "./lib/deployment.mjs";
import { arg, connect, read, withRetry } from "./lib/tx.mjs";

const { positionals } = parse(
  `Usage: node scripts/verify.mjs [file]

Checks every contract and transaction of a deployment file on Stellar testnet.
Needs no keys. The default file is deployments/testnet.json.`,
  {},
  true,
);

let failed = 0;

/** Runs one check, which returns null when it holds or the reason it does not. */
async function check(label, test) {
  let problem;
  try {
    problem = await test();
  } catch (err) {
    problem = err.message.slice(0, 200);
  }
  if (problem) failed += 1;
  console.log(problem ? `FAIL  ${label}: ${problem}` : `PASS  ${label}`);
}

const same = (actual, expected) =>
  actual === expected ? null : `expected ${expected}, found ${actual}`;

async function horizon(resource) {
  return withRetry(async () => {
    const res = await fetch(`${HORIZON_URL}${resource}`, {
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw Object.assign(new Error(`Horizon answered ${res.status}`), { status: res.status });
    }
    return res.json();
  });
}

function rawKey(id) {
  return Buffer.from(
    id.startsWith("C") ? StrKey.decodeContract(id) : StrKey.decodeEd25519PublicKey(id),
  );
}

const file = path.resolve(positionals[0] ?? path.join(ROOT_DIR, "deployments/testnet.json"));
let d;
let server;
try {
  d = readDeploymentFile(file);
  if (d.passphrase !== PASSPHRASE) throw new Error("The passphrase is not the testnet one");
  server = await connect(d.rpcUrl);
} catch (err) {
  console.log(`FAIL  ${err.message}`);
  process.exit(1);
}
console.log(`Checking ${file}\n`);

for (const [label, id, wasm] of [
  ["Treasury", d.treasury, d.treasuryWasm],
  ["Fund desk", d.desk, d.deskWasm],
]) {
  await check(`${label} ${id} runs the recorded code`, async () => {
    const instance = await withRetry(() => server.getContractInstance(id));
    const { executable } = instance;
    if (executable.type !== "contractExecutableWasm") return `it is a ${executable.type}`;
    return same(Buffer.from(executable.wasmHash.value).toString("hex"), wasm);
  });
}

await check("Treasury has the recorded owner, assets and desk", async () => {
  const config = await read(server, d.treasury, "config");
  return (
    same(config.owner, d.owner) ??
    same(config.cash, d.cash) ??
    same(config.share, d.share) ??
    same(config.desk, d.desk)
  );
});
await check("Fund desk has the recorded admin and assets", async () => {
  return (
    same(await read(server, d.desk, "admin"), d.deskAdmin) ??
    same(await read(server, d.desk, "cash"), d.cash) ??
    same(await read(server, d.desk, "share"), d.share)
  );
});

let cashIssuer;
await check(`Test dollar ${d.cash} is a ${d.cashCode} asset contract`, async () => {
  const [code, issuer] = (await read(server, d.cash, "name")).split(":");
  cashIssuer = issuer;
  return same(code, d.cashCode);
});
await check(`Fund share ${d.share} is ${d.shareCode} from its issuer`, async () =>
  same(await read(server, d.share, "name"), `${d.shareCode}:${d.shareIssuer}`),
);
await check("Fund share is controlled by the desk", async () =>
  same(await read(server, d.share, "admin"), d.desk),
);
await check("Fund share needs approval and allows freeze and clawback", async () => {
  const account = await horizon(`/accounts/${d.shareIssuer}`);
  if (!account) return "the issuer account does not exist";
  const { auth_required, auth_revocable, auth_clawback_enabled } = account.flags;
  return auth_required && auth_revocable && auth_clawback_enabled
    ? null
    : `the flags are ${JSON.stringify(account.flags)}`;
});
await check("Treasury may hold fund shares", async () =>
  same(await read(server, d.desk, "is_allowed", [arg.address(d.treasury)]), true),
);

await check("The file lists transactions", () =>
  Array.isArray(d.transactions) && d.transactions.length > 0 ? null : "none found",
);
// Every recorded transaction must involve one of this deployment's own addresses.
const own = [d.treasury, d.desk, d.cash, d.share, d.shareIssuer, d.owner, d.deskAdmin, cashIssuer]
  .filter(Boolean)
  .flatMap((id) => {
    try {
      return [rawKey(id)];
    } catch {
      return [];
    }
  });
for (const { label, hash } of d.transactions) {
  await check(`${label} ${hash}`, async () => {
    if (!/^[0-9a-f]{64}$/.test(hash)) return "not a transaction hash";
    const tx = await horizon(`/transactions/${hash}`);
    if (!tx) return "not found on testnet";
    if (!tx.successful) return "it failed on chain";
    const envelope = Buffer.from(tx.envelope_xdr, "base64");
    return own.some((key) => envelope.includes(key))
      ? null
      : "it does not involve this deployment";
  });
}

console.log(failed ? `\n${failed} checks failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
