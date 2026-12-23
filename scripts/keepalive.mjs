import { parse } from "./lib/args.mjs";
import {
  defaultDeploymentName,
  deploymentPath,
  readDeploymentFile,
} from "./lib/deployment.mjs";
import { loadKeys } from "./lib/keys.mjs";
import {
  daysToLedgers,
  keepEntry,
  neverStored,
  priceEntry,
  readLifetimes,
  toDays,
} from "./lib/ttl.mjs";
import { connect } from "./lib/tx.mjs";

const usage = `Usage: node scripts/keepalive.mjs --days N [--name local|testnet] [--dry-run]

Contract code and data on Stellar are archived when their paid lifetime ends.
Gives every entry the deployment needs at least N more days, and restores the
archived ones. Each entry is its own transaction.
  --days     lifetime every entry should have from now, up to 179
  --name     which deployment (default: local when it exists)
  --dry-run  print the cost of each entry and send nothing; needs no keys`;

const { days, name = defaultDeploymentName(), "dry-run": dryRun } = parse(usage, {
  days: { type: "string" },
  name: { type: "string" },
  "dry-run": { type: "boolean", default: false },
});
const target = Number(days);
if (!(target > 0 && target < 180)) {
  console.error(`--days must be between 0 and 179\n\n${usage}`);
  process.exit(2);
}

const ledgers = daysToLedgers(target);
let failed = 0;
try {
  const deployment = readDeploymentFile(deploymentPath(name));
  const signer = dryRun ? null : loadKeys(name).cashIssuer;
  const server = await connect(deployment.rpcUrl);
  const entries = await readLifetimes(server, deployment);
  let total = 0;
  for (const entry of entries) {
    const archived = entry.left === null || entry.left < 0;
    const life = archived ? "archived or missing" : `${toDays(entry.left).toFixed(1)} days left`;
    if (!archived && entry.left >= ledgers) {
      console.log(`${entry.label}: ${life}, enough`);
      continue;
    }
    try {
      const fee = await priceEntry(server, deployment.owner, entry, ledgers);
      const cost = Number(fee) / 1e7;
      total += cost;
      const step = archived ? "restore" : "extend";
      console.log(`${entry.label}: ${life}, ${step} costs ${cost.toFixed(2)} test XLM`);
      if (!dryRun) {
        for (const hash of await keepEntry(server, signer, entry, ledgers)) {
          console.log(`  ${hash}`);
        }
      }
    } catch (err) {
      if (neverStored(err)) {
        console.log(`${entry.label}: nothing stored yet`);
        continue;
      }
      failed += 1;
      console.log(`${entry.label}: ${life}, failed: ${err.message.slice(0, 300)}`);
    }
  }
  console.log(`\nTotal ${dryRun ? "estimate" : "priced"}: ${total.toFixed(2)} test XLM`);
} catch (err) {
  console.error(err.message);
  failed += 1;
}
process.exit(failed ? 1 : 0);
