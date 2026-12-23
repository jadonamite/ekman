import assert from "node:assert/strict";
import { test } from "node:test";
import { keysFrom } from "./fund.mjs";
import { Lanes, Limit } from "./lanes.mjs";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("one seed always gives the same separate keys", () => {
  const seed = "a".repeat(32);
  const first = Object.values(keysFrom(seed)).map((k) => k.publicKey());
  assert.deepEqual(Object.values(keysFrom(seed)).map((k) => k.publicKey()), first);
  assert.equal(new Set(first).size, first.length);
  assert.notEqual(Object.values(keysFrom("b".repeat(32)))[0].publicKey(), first[0]);
  assert.throws(() => keysFrom("short"));
  assert.throws(() => keysFrom(undefined));
});

test("jobs in one lane never overlap, and a failure does not block the next", async () => {
  const lanes = new Lanes();
  const seen = [];
  const job = (name, ms, fails) => async () => {
    seen.push(`${name} starts`);
    await wait(ms);
    seen.push(`${name} ends`);
    if (fails) throw new Error(name);
  };
  const first = lanes.run("x", job("a", 20, true));
  const second = lanes.run("x", job("b", 1));
  const other = lanes.run("y", job("c", 1));
  await assert.rejects(first);
  await Promise.all([second, other]);
  assert.ok(seen.indexOf("a ends") < seen.indexOf("b starts"));
  assert.ok(seen.indexOf("c ends") < seen.indexOf("a ends"));
});

test("a limit counts per key and frees up after its window", () => {
  const limit = new Limit(2, 1_000);
  assert.ok(limit.take("a", 0));
  assert.ok(limit.take("a", 1));
  assert.ok(!limit.take("a", 2));
  assert.ok(limit.take("b", 2));
  assert.ok(limit.take("a", 1_001));
});

test("a use that is given back can be taken again", () => {
  const limit = new Limit(1, 1_000);
  assert.ok(limit.take("a", 0));
  limit.undo("a");
  assert.ok(limit.take("a", 1));
  assert.ok(!limit.take("a", 2));
});
