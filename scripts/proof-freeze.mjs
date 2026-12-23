import { parse } from "./lib/args.mjs";
import { deploymentPath, readDeploymentFile, writeDeployment } from "./lib/deployment.mjs";
import { loadKeys } from "./lib/keys.mjs";
import { UNIT } from "./lib/config.mjs";
import { arg, call, chainTime, connect, read, sleep, submit } from "./lib/tx.mjs";

const HOLD = 0;
const NOT_ALLOWED = 5;
/** Fund days before the payout, on top of the lead time: enough to redeem after approval returns. */
const FUND_DAYS_AHEAD = 3;
const WAIT_MS = 600_000;
const POLL_MS = 10_000;

const { name } = parse(
  `Usage: node scripts/proof-freeze.mjs [--name testnet]

Schedules a payout that needs fund shares, freezes the treasury as the fund admin
and checks that its plan stops ordering and names that payout as short. Then
approves the treasury again. Run it while the keeper is running, so the payout is
made when it falls due. Adds the transactions to deployments/<name>.json.`,
  { name: { type: "string", default: "testnet" } },
);

const units = (amount) => (Number(amount) / 1e7).toLocaleString("en-US");

function check(condition, message) {
  if (!condition) throw new Error(`Check failed: ${message}`);
  console.log(`  ok: ${message}`);
}

try {
  const d = readDeploymentFile(deploymentPath(name));
  const { deskAdmin, owner, supplier } = loadKeys(name);
  const server = await connect(d.rpcUrl);
  const treasury = arg.address(d.treasury);
  const desk = (method) => submit(server, deskAdmin, call(d.desk, method, [treasury]));
  const plan = async (label) => {
    const p = await read(server, d.treasury, "plan");
    console.log(
      `${label}: action ${p.action}, reason ${p.reason}, frozen ${p.frozen}, shares ${units(p.shares)}`,
    );
    return p;
  };

  const before = await plan("Before");
  check(!before.frozen, "the treasury starts approved");
  check(before.short_payout == null, "every payout is covered");
  check((await read(server, d.treasury, "payouts")).length === 0, "no other payout is waiting");

  const amount = ((before.cash + before.share_value / 2n) / (1_000n * UNIT)) * 1_000n * UNIT;
  check(amount > before.cash, "the new payout needs fund shares");
  const { lead_secs: lead } = await read(server, d.treasury, "policy");
  const { day_secs: day } = await read(server, d.desk, "calendar");
  const wait = FUND_DAYS_AHEAD * Number(day) + Number(lead);
  const added = await submit(
    server,
    owner,
    call(d.treasury, "add_payout", [
      arg.address(supplier.publicKey()),
      arg.i128(amount),
      arg.u64((await chainTime(server)) + wait),
    ]),
  );
  const id = added.returnValue;
  console.log(`Schedule payout ${id}, ${units(amount)}: ${added.hash}`);

  let failure;
  const freeze = await desk("freeze");
  console.log(`Freeze: ${freeze.hash}`);
  try {
    let during = await plan("Frozen");
    check(during.frozen, "the plan says the treasury is frozen");
    check(during.short_payout === id, `payout ${id} is short by ${units(during.short_amount)}`);
    console.log("Waiting until the treasury would normally redeem for this payout");
    const giveUp = Date.now() + WAIT_MS;
    while (during.reason !== NOT_ALLOWED && Date.now() < giveUp) {
      await sleep(POLL_MS);
      during = await read(server, d.treasury, "plan");
    }
    check(during.action === HOLD && during.reason === NOT_ALLOWED, "it holds, reason NotAllowed");
  } catch (err) {
    failure = err;
  }
  // Approval is restored even when a check above failed.
  const approve = await desk("approve");
  console.log(`Approve: ${approve.hash}`);
  if (failure) throw failure;

  const after = await plan("After");
  check(!after.frozen && after.short_payout == null, "approved, and the payout is covered again");

  d.transactions.push(
    { label: `Schedule ${units(amount)} for supplier`, hash: added.hash },
    { label: "The fund freezes the treasury", hash: freeze.hash },
    { label: "The fund approves the treasury again", hash: approve.hash },
  );
  console.log(`Updated ${writeDeployment(name, d)}`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
