import fs from "node:fs";
import path from "node:path";
import { DEPLOYMENTS_DIR } from "./config.mjs";

const REQUIRED_FIELDS = [
  "network",
  "rpcUrl",
  "passphrase",
  "treasury",
  "desk",
  "cash",
  "share",
  "cashCode",
  "shareCode",
  "shareIssuer",
  "owner",
  "deskAdmin",
  "deployedAt",
  "transactions",
];

export function deploymentPath(name) {
  if (!/^[a-z0-9-]+$/.test(name)) {
    throw new Error(`Invalid deployment name "${name}"`);
  }
  return path.join(DEPLOYMENTS_DIR, `${name}.json`);
}

/** The local deployment when there is one, otherwise the tracked one. */
export function defaultDeploymentName() {
  return fs.existsSync(deploymentPath("local")) ? "local" : "testnet";
}

export function readDeploymentFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Deployment file not found: ${filePath}`);
  }
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const missing = REQUIRED_FIELDS.filter((field) => data[field] == null);
  if (missing.length > 0) {
    throw new Error(`${filePath} is missing: ${missing.join(", ")}`);
  }
  if (data.network !== "testnet") {
    throw new Error(`${filePath} is not a testnet deployment`);
  }
  return data;
}

export function writeDeployment(name, data) {
  const missing = REQUIRED_FIELDS.filter((field) => data[field] == null);
  if (missing.length > 0) {
    throw new Error(`Deployment is missing: ${missing.join(", ")}`);
  }
  const filePath = deploymentPath(name);
  fs.mkdirSync(DEPLOYMENTS_DIR, { recursive: true });
  // Rename so readers never see a half-written file.
  fs.writeFileSync(`${filePath}.tmp`, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(`${filePath}.tmp`, filePath);
  return filePath;
}
