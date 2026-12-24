import assert from "node:assert/strict";
import { test } from "node:test";
import { Faucet, TEST_CASH } from "./faucet.mjs";

const refused = (status) => (err) => err.status === status;

test("gives test dollars once, and remembers the transaction", async () => {
  let balance = 0n;
  const faucet = new Faucet(async () => balance, async (_, amount) => ((balance += amount), { hash: "h1" }));
  assert.deepEqual(faucet.status("a"), { sending: false, hash: null });
  assert.deepEqual(await faucet.give("a", "v"), { hash: "h1" });
  assert.deepEqual(faucet.status("a"), { sending: false, hash: "h1" });
  await assert.rejects(faucet.give("a", "v"), refused(429));
  balance = 0n;
  await assert.rejects(faucet.give("a", "v"), /once a day/);
});

test("two requests at once send one payment", async () => {
  let sent = 0;
  const faucet = new Faucet(async () => 0n, async () => ({ hash: `h${++sent}` }));
  const [a, b] = await Promise.all([faucet.give("a", "v"), faucet.give("a", "v")]);
  assert.equal(sent, 1);
  assert.equal(a.hash, b.hash);
});

test("an account that has not accepted the dollar is told so, and loses nothing", async () => {
  let balance = null;
  const faucet = new Faucet(async () => balance, async () => ({ hash: "h" }));
  await assert.rejects(faucet.give("a", "v"), refused(409));
  balance = 0n;
  assert.ok(await faucet.give("a", "v"));
});

test("a payment that fails can be asked for again", async () => {
  let fails = true;
  const faucet = new Faucet(async () => 0n, async () => {
    if (fails) throw new Error("down");
    return { hash: "h" };
  });
  await assert.rejects(faucet.give("a", "v"), /down/);
  fails = false;
  assert.ok(await faucet.give("a", "v"));
});

test("one network cannot empty the faucet, and a refusal does not use up the owner's turn", async () => {
  const faucet = new Faucet(async () => 0n, async () => ({ hash: "h" }));
  for (const owner of "abcde") await faucet.give(owner, "v");
  await assert.rejects(faucet.give("f", "v"), /This network/);
  assert.ok(await faucet.give("f", "w"));
  assert.equal(TEST_CASH, 2_500_000_000_000n);
});

test("money that arrived counts, even when its answer was lost", async () => {
  let balance = 0n;
  const faucet = new Faucet(async () => balance, async (_, amount) => {
    balance += amount;
    throw Object.assign(new Error("no answer"), { hash: "h9" });
  });
  assert.deepEqual(await faucet.give("a", "v"), { hash: "h9" });
});
