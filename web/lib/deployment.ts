import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import type { DeploymentConfig } from "./types.ts";

export type Deployment =
  | { source: "local" | "testnet"; config: DeploymentConfig }
  | { source: "local" | "testnet"; error: string }
  | { source: "none" };

/** Finds a folder at the repo root, whether the app runs from there or from web/. */
function repoPath(name: string): string {
  const here = path.resolve(process.cwd(), name);
  return fs.existsSync(here) ? here : path.resolve(process.cwd(), "..", name);
}

/** Reads deployments/local.json, or testnet.json when there is no local file. */
export function readDeployment(): Deployment {
  for (const source of ["local", "testnet"] as const) {
    const file = path.join(repoPath("deployments"), `${source}.json`);
    if (!fs.existsSync(file)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(file, "utf8")) as DeploymentConfig;
      if (!config.treasury || !config.desk || !config.rpcUrl || !config.passphrase) {
        return { source, error: `deployments/${source}.json is incomplete. Deploy again to rewrite it.` };
      }
      return { source, config };
    } catch {
      return { source, error: `deployments/${source}.json could not be read. Deploy again to rewrite it.` };
    }
  }
  return { source: "none" };
}

/** The local deployment, when this server may sign for it. */
export function signableDeployment(): DeploymentConfig | null {
  if (process.env.NODE_ENV !== "development" || process.env.EKMAN_FIXTURE === "1") return null;
  const found = readDeployment();
  return found.source === "local" && "config" in found ? found.config : null;
}

/** Finds the key for `address` among the testnet keys in .demo/. */
export function demoKeypair(address: string): Keypair {
  const dir = repoPath(".demo");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  for (const file of files) {
    const keys = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as Record<
      string,
      { publicKey?: string; secret?: string } | null
    >;
    for (const entry of Object.values(keys)) {
      if (entry?.secret && entry.publicKey === address) return Keypair.fromSecret(entry.secret);
    }
  }
  throw new Error("The owner's testnet key is not in .demo/. Run the demo again to create it.");
}
