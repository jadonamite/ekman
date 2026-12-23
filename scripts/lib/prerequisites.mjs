import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function run(command, args) {
  const { status, stdout, error } = spawnSync(command, args, { encoding: "utf8" });
  return error || status !== 0 ? null : stdout.trim();
}

const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);

/** Returns a message for every missing tool, each with the command that installs it. */
export function missingPrerequisites(rootDir) {
  const missing = [];
  const need = (ok, what, install) => {
    if (!ok) missing.push(`${what}\n    Install: ${install}`);
  };

  need(
    nodeMajor > 22 || (nodeMajor === 22 && nodeMinor >= 13),
    `Node 22.13 or newer is needed; this is ${process.versions.node}.`,
    "nvm install 22 && nvm use 22   (or download it from https://nodejs.org)",
  );
  need(run("pnpm", ["--version"]), "pnpm was not found.", "npm install -g pnpm");
  need(
    fs.existsSync(path.join(rootDir, "node_modules/@stellar/stellar-sdk")),
    "The project's packages are not installed.",
    "pnpm install",
  );

  const rustc = run("cargo", ["--version"]) && run("rustc", ["--version"]);
  need(
    rustc,
    "Rust was not found.",
    "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh",
  );
  if (rustc) {
    const [, major, minor] = /rustc (\d+)\.(\d+)/.exec(rustc) ?? [];
    need(
      Number(major) > 1 || Number(minor) >= 91,
      `Rust 1.91 or newer is needed; this is ${rustc}.`,
      "rustup update stable",
    );
    const sysroot = run("rustc", ["--print", "sysroot"]) ?? "";
    need(
      fs.existsSync(path.join(sysroot, "lib/rustlib/wasm32v1-none")),
      "The Rust target wasm32v1-none is not installed.",
      "rustup target add wasm32v1-none",
    );
  }
  need(
    run("stellar", ["--version"]),
    "The Stellar CLI was not found.",
    process.platform === "darwin"
      ? "brew install stellar-cli"
      : "cargo install --locked stellar-cli",
  );
  return missing;
}
