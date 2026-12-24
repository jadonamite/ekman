import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const DEMO_DIR = path.join(ROOT_DIR, ".demo");
export const DEPLOYMENTS_DIR = path.join(ROOT_DIR, "deployments");

export const PASSPHRASE = "Test SDF Network ; September 2015";
export const RPC_URL =
  process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
export const HORIZON_URL =
  process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";

export const WASM_DIR = path.join(
  path.resolve(ROOT_DIR, process.env.CARGO_TARGET_DIR || "target"),
  "wasm32v1-none",
  "release",
);

/** One unit of cash or shares: both assets have 7 decimals. */
export const UNIT = 10_000_000n;

/** The dollar that treasuries hold. Without an issuer here, the fund issues a test one itself. */
export const CASH = { code: "USDC", issuer: process.env.EKMAN_CASH_ISSUER || null };

/** Fund days of five minutes, cut-off three minutes in, settled next day. */
export const CALENDAR = {
  day_secs: 300n,
  cutoff_secs: 180n,
  settle_days: 1,
  closed_mask: 0,
};
