import { spawnSync } from "node:child_process";
import { ROOT_DIR } from "./config.mjs";

/** Compiles both contracts with the Stellar CLI. */
export function buildContracts() {
  for (const crate of ["ekman-desk", "ekman-treasury"]) {
    const { status, error } = spawnSync(
      "stellar",
      ["contract", "build", "--locked", "--package", crate],
      { cwd: ROOT_DIR, stdio: "inherit" },
    );
    if (error || status !== 0) {
      throw new Error(`Building ${crate} failed${error ? `: ${error.message}` : ""}`);
    }
  }
}
