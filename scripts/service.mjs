import http from "node:http";
import { StrKey } from "@stellar/stellar-sdk";
import { visitorOf } from "./lib/caller.mjs";
import { deploymentPath, readDeploymentFile } from "./lib/deployment.mjs";
import { Faucet } from "./lib/faucet.mjs";
import { Fund, KEEPER_ROLES } from "./lib/fund.mjs";
import { Alerts } from "./lib/alerts.mjs";
import { Keeper } from "./lib/keeper.mjs";
import { Mailer } from "./lib/mail.mjs";
import { Names } from "./lib/names.mjs";
import { Sealer, Tokens } from "./lib/proof.mjs";
import { Sponsor } from "./lib/sponsor.mjs";
import { fundWithFriendbot } from "./lib/keys.mjs";
import { Lanes, Limit } from "./lib/lanes.mjs";
import { Refusal } from "./lib/refusal.mjs";
import { chainTime, connect, sleep, topUp } from "./lib/tx.mjs";

/*
 * The hosted service: opens a treasury for each visitor, prices the stand-in fund, and keeps
 * every treasury swept and its payouts paid. It never holds an owner's key.
 */
const PORT = Number(process.env.PORT || 4311);
const POLL_MS = 5_000;
/** A treasury with nothing scheduled and no open orders is looked at this often. */
const IDLE_MS = 60_000;
/** One where something just failed is looked at again after this. */
const RETRY_MS = 15_000;
const MAX_TREASURIES = 400;
const MAX_BODY = 20_000;
/** Alerts look for new activity this often. */
const ALERTS_MS = 60_000;
const SITE = (process.env.EKMAN_SITE_URL || "https://ekman.namite.xyz").replace(/\/$/, "");
const HOUR = 3_600_000;
/** The fund grows slowly here, because its five-minute days go by quickly. */
const NAV_GROWTH_PPM = 5n;

const log = (line) => console.log(`${new Date().toISOString().slice(11, 19)}  ${line}`);
const perVisitor = new Limit(3, HOUR);
const overall = new Limit(40, HOUR);

let fund = null;
let faucet = null;
let alerts = null;
let names = null;
let sponsor = null;
let problem = null;
let lastRound = 0;
const opening = new Map();
/** The step each opening has reached, by owner. */
const steps = new Map();
const keepers = new Map();
const nextLook = new Map();
const keeperLanes = new Lanes();

async function open(owner, visitor) {
  const existing = fund.treasuryOf(owner);
  if (existing) return existing;
  if (opening.has(owner)) return opening.get(owner);
  if (fund.treasuries.size + opening.size >= MAX_TREASURIES) {
    throw new Refusal(503, "Every test treasury has been taken. The recorded proof run is still open to explore.");
  }
  const allowed = perVisitor.take(visitor);
  if (!allowed || !overall.take("all")) {
    if (allowed) perVisitor.undo(visitor);
    throw new Refusal(
      429,
      allowed
        ? `Ekman has opened ${overall.max} treasuries in the last hour, which is its limit.`
        : `This network has opened ${perVisitor.max} treasuries in the last hour, which is the limit.`,
    );
  }
  const job = (async () => {
    // The owner's account needs test XLM to pay for its own transactions.
    const treasury = await fund.open(owner, (step) => steps.set(owner, step), () => fundWithFriendbot(owner));
    log(`Opened ${treasury.id}`);
    return treasury;
  })();
  opening.set(owner, job);
  try {
    return await job;
  } catch (err) {
    perVisitor.undo(visitor);
    throw err;
  } finally {
    opening.delete(owner);
    steps.delete(owner);
  }
}

function keeperFor(id) {
  if (!keepers.has(id)) {
    const role = KEEPER_ROLES[keepers.size % KEEPER_ROLES.length];
    const tag = id.slice(0, 6);
    keepers.set(id, {
      role,
      keeper: new Keeper(
        fund.server,
        { treasury: id, desk: fund.desk },
        { keeper: fund.keys[role], deskAdmin: fund.keys.deskAdmin },
        (line) => log(`${tag}  ${line}`),
      ),
    });
  }
  return keepers.get(id);
}

/** Prices the fund and looks after every treasury that may have something due. */
async function round(pricer) {
  const wanted = [...fund.treasuries.keys()].filter((id) => (nextLook.get(id) ?? 0) <= Date.now());
  if (wanted.length === 0) return;
  await pricer.loadCalendar();
  const seen = await Promise.all(
    wanted.map((id, i) =>
      sleep(Math.floor(i / 5) * 250)
        .then(async () => {
          const { keeper } = keeperFor(id);
          keeper.calendar = pricer.calendar;
          return { id, state: await keeper.load() };
        })
        .catch((err) => log(`${id.slice(0, 6)}  could not be read: ${err.message.slice(0, 200)}`)),
    ),
  );
  const found = seen.filter(Boolean);
  const orders = found.flatMap(({ state }) => state.orders);
  if (orders.length > 0 || found.some(({ state }) => state.payouts.length > 0)) {
    await fund.lanes.run("deskAdmin", async () => pricer.strikeNav(await chainTime(fund.server), orders));
  }
  await Promise.all(
    found.map(({ id, state }) => {
      const { role, keeper } = keeperFor(id);
      return keeperLanes.run(role, async () => {
        const idle = state.orders.length === 0 && state.payouts.length === 0;
        nextLook.set(id, Date.now() + (idle ? IDLE_MS : POLL_MS));
        try {
          if (!(await keeper.tend(state))) nextLook.set(id, Date.now() + RETRY_MS);
        } catch (err) {
          log(`${id.slice(0, 6)}  ${err.message.slice(0, 200)}`);
        }
      });
    }),
  );
}

async function run() {
  while (!fund) {
    try {
      const { deskWasm, treasuryWasm } = readDeploymentFile(deploymentPath("testnet"));
      const code = { desk: Buffer.from(deskWasm, "hex"), treasury: Buffer.from(treasuryWasm, "hex") };
      const next = new Fund(await connect(), process.env.EKMAN_SEED, code, log);
      await next.start();
      if (next.printsCash) faucet = new Faucet((owner) => next.cashOf(owner), (to, amount) => next.mint(to, amount));
      const seed = process.env.EKMAN_SEED;
      names = new Names(next);
      names.load(next.entries);
      alerts = new Alerts({ fund: next, mailer: new Mailer({ log }), tokens: new Tokens(seed), sealer: new Sealer(seed), site: SITE, log });
      alerts.load(next.entries);
      sponsor = new Sponsor({ fund: next, keypair: next.keys.sponsor, topUp: (id, target) => topUp(next.server, id, target), log });
      fund = next;
      problem = null;
    } catch (err) {
      problem = err.message.slice(0, 200);
      log(`Not ready: ${problem}`);
      await sleep(10_000);
    }
  }
  const pricer = new Keeper(
    fund.server,
    { treasury: null, desk: fund.desk },
    { deskAdmin: fund.keys.deskAdmin },
    log,
    NAV_GROWTH_PPM,
  );
  void (async () => {
    for (;;) {
      await sleep(ALERTS_MS);
      await alerts.watch().catch((err) => log(`alerts: ${err.message.slice(0, 200)}`));
    }
  })();
  for (;;) {
    try {
      await round(pricer);
      lastRound = Date.now();
      problem = null;
    } catch (err) {
      problem = err.message.slice(0, 200);
      log(`Trying again: ${problem}`);
    }
    await sleep(POLL_MS);
  }
}

async function readBody(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Refusal(413, "The request is too large.");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Refusal(400, "The request was not valid JSON.");
  }
}

async function answer(req) {
  const { pathname } = new URL(req.url, "http://service");
  // Uptime checks often ask with HEAD.
  if (["GET", "HEAD"].includes(req.method) && (pathname === "/healthz" || pathname === "/")) {
    const late = fund !== null && Date.now() - lastRound > 5 * 60_000 && lastRound > 0;
    return [late ? 503 : 200, { ready: fund !== null, treasuries: fund?.treasuries.size ?? 0, problem }];
  }
  if (!fund) throw new Refusal(503, "The service is starting.", true);
  if (req.method === "GET" && pathname === "/fund") return [200, fund.describe()];
  const [, path, id] = pathname.split("/");
  if (path === "treasuries" && req.method === "GET" && id) {
    const treasury = fund.treasuries.get(id);
    if (!treasury) throw new Refusal(404, "This treasury was not opened here.");
    return [200, treasury];
  }
  if (path === "treasuries" && req.method === "POST" && !id) {
    const { owner } = (await readBody(req)) ?? {};
    if (typeof owner !== "string" || !StrKey.isValidEd25519PublicKey(owner)) {
      throw new Refusal(400, "The owner has to be a Stellar account address.");
    }
    return [201, await open(owner, await visitorOf(req))];
  }
  if (path === "usdc") {
    if (!faucet) throw new Refusal(404, "There is no test USDC on this network.");
    if (req.method === "GET" && id) return [200, faucet.status(id)];
    if (req.method === "POST" && !id) {
      const { owner } = (await readBody(req)) ?? {};
      if (typeof owner !== "string" || !fund.treasuryOf(owner)) throw new Refusal(403, "Open a treasury first.");
      return [201, await faucet.give(owner, await visitorOf(req))];
    }
  }
  if (path === "sponsor" && req.method === "POST" && !id) {
    const { xdr } = (await readBody(req)) ?? {};
    return [200, sponsor.bump(xdr)];
  }
  if (path === "names") {
    if (req.method === "GET" && id) {
      const treasury = names.lookup(decodeURIComponent(id));
      return treasury ? [200, { name: decodeURIComponent(id).toLowerCase(), treasury }] : [404, { error: "No treasury has that name." }];
    }
    if (req.method === "POST" && !id) return [200, await names.claim((await readBody(req)) ?? {})];
  }
  if (path === "name-of" && req.method === "GET" && id) return [200, { name: names.nameOf(id) }];
  if (path === "alerts") {
    if (req.method === "POST" && id === "confirm") return [200, await alerts.confirm(((await readBody(req)) ?? {}).t)];
    if (req.method === "POST" && id === "stop") return [200, await alerts.stop(((await readBody(req)) ?? {}).t)];
    if (req.method === "POST" && !id) return [200, await alerts.ask((await readBody(req)) ?? {})];
    if (req.method === "GET" && id) return [200, alerts.status(id)];
  }
  if (path === "openings" && req.method === "GET" && id) {
    return [200, { step: fund.treasuryOf(id) ? "done" : (steps.get(id) ?? null) }];
  }
  if (path === "wake" && req.method === "POST" && fund.treasuries.has(id)) {
    nextLook.delete(id);
    return [202, { ok: true }];
  }
  throw new Refusal(404, "Not found.");
}

const server = http.createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  if (req.method === "OPTIONS") return send(204);
  try {
    send(...(await answer(req)));
  } catch (err) {
    if (!(err instanceof Refusal)) log(`${req.method} ${req.url}: ${err.message.slice(0, 300)}`);
    send(err.status ?? 502, {
      error: err instanceof Refusal ? err.message : "Stellar's testnet did not accept that.",
      retry: err.retry,
    });
  }
});
server.listen(PORT, () => log(`Listening on ${PORT}`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
void run();
