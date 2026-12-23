import fs from "node:fs";
import { parse } from "./lib/args.mjs";
import { buildContracts } from "./lib/build.mjs";
import { deployAll } from "./lib/deploy.mjs";
import { deploymentPath } from "./lib/deployment.mjs";
import { connect } from "./lib/tx.mjs";

const { name, force, "skip-build": skipBuild } = parse(
  `Usage: node scripts/deploy.mjs [--name testnet] [--force] [--skip-build]

Deploys a new treasury, fund desk and both stand-in assets to Stellar testnet,
schedules sample payouts and writes deployments/<name>.json.
  --force       replace an existing deployment file and its keys
  --skip-build  use the contract code that is already compiled`,
  {
    name: { type: "string", default: "testnet" },
    force: { type: "boolean", default: false },
    "skip-build": { type: "boolean", default: false },
  },
);

try {
  if (fs.existsSync(deploymentPath(name)) && !force) {
    throw new Error(`deployments/${name}.json exists. Pass --force to replace it.`);
  }
  if (!skipBuild) buildContracts();
  await deployAll(await connect(), name);
  console.log(`Next: node scripts/keeper.mjs --name ${name}`);
} catch (err) {
  console.error(`Deployment failed: ${err.message}`);
  process.exit(1);
}
