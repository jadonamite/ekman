import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parse } from "./lib/args.mjs";
import { missingPrerequisites } from "./lib/prerequisites.mjs";

const ROOT_DIR = path.resolve(import.meta.dirname ?? "scripts", "..");
const LOCAL_FILE = path.join(ROOT_DIR, "deployments/local.json");
const WEB_URL = "http://localhost:4310";
const WEB_WAIT_MS = 120_000;

const { resume, "skip-build": skipBuild } = parse(
  `Usage: pnpm demo [--resume] [--skip-build]

Builds the contracts, deploys them to Stellar testnet with new test keys, then
runs the keeper and the web app until Ctrl+C.
  --resume      keep the current local deployment instead of making a new one
  --skip-build  use the contract code that is already compiled`,
  {
    resume: { type: "boolean", default: false },
    "skip-build": { type: "boolean", default: false },
  },
);

const missing = missingPrerequisites(ROOT_DIR);
if (missing.length > 0) {
  console.error(`The demo cannot start yet:\n\n  ${missing.join("\n\n  ")}\n`);
  process.exit(1);
}

if (resume) {
  if (!fs.existsSync(LOCAL_FILE)) {
    console.error("There is no local deployment to resume. Run: pnpm demo");
    process.exit(1);
  }
} else {
  // Imported late so that missing packages are reported above.
  const { buildContracts } = await import("./lib/build.mjs");
  const { deployAll } = await import("./lib/deploy.mjs");
  const { connect } = await import("./lib/tx.mjs");
  try {
    if (!skipBuild) buildContracts();
    const server = await connect();
    fs.rmSync(LOCAL_FILE, { force: true });
    await deployAll(server, "local");
  } catch (err) {
    console.error(`\nThe demo could not be deployed: ${err.message}`);
    process.exit(1);
  }
}

const children = new Map();
let stopping = false;

/** Starts a process in its own group so that everything under it can be stopped. */
function start(name, command, args) {
  const child = spawn(command, args, {
    cwd: ROOT_DIR,
    detached: true,
    env: { ...process.env, EKMAN_FIXTURE: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.set(name, child);
  for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.setEncoding("utf8").on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) if (line.trim()) console.log(`[${name}] ${line}`);
    });
  }
  child.on("error", (err) => console.error(`[${name}] could not start: ${err.message}`));
  child.on("close", (code) => {
    children.delete(name);
    if (!stopping) {
      console.error(`\n[${name}] stopped unexpectedly (exit code ${code}).`);
      if (children.size > 0) console.error(`Still running: ${[...children.keys()].join(", ")}`);
    }
    if (children.size === 0) process.exit(stopping ? 0 : 1);
  });
  return child;
}

function signalAll(signal) {
  for (const child of children.values()) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // The group has already gone.
    }
  }
}

function stop() {
  if (stopping) return signalAll("SIGKILL");
  stopping = true;
  console.log("\nStopping the keeper and the web app");
  signalAll("SIGTERM");
  setTimeout(() => signalAll("SIGKILL"), 60_000).unref();
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

async function answers() {
  try {
    const res = await fetch(`${WEB_URL}/treasury`, { signal: AbortSignal.timeout(30_000) });
    return res.status;
  } catch {
    return null;
  }
}

start("keeper", process.execPath, ["scripts/keeper.mjs", "--name", "local"]);

if ((await answers()) !== null) {
  console.error(
    `\nThe web app was not started: something already answers on ${WEB_URL}. Stop it and run: pnpm demo --resume`,
  );
} else {
  const web = start("web", "pnpm", ["--filter", "@ekman/web", "dev"]);
  const giveUp = Date.now() + WEB_WAIT_MS;
  let status = null;
  while (status === null && web.exitCode === null && !stopping && Date.now() < giveUp) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    status = await answers();
  }
  if (!stopping) {
    if (status === 200) {
      console.log(`\nEkman is running at ${WEB_URL}. Press Ctrl+C to stop.\n`);
    } else {
      console.error(
        `\nThe web app is not working (${status ? `HTTP ${status}` : "no answer"}); see the [web] lines above. The keeper keeps running.\n`,
      );
    }
  }
}
