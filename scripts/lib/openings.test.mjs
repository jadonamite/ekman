import assert from "node:assert/strict";
import { test } from "node:test";
import { Openings } from "./openings.mjs";

const ok = async () => "opened";
const broken = async () => {
  throw new Error("faucet down");
};

test("one visitor is stopped at their limit without using anyone else's places", async () => {
  const openings = new Openings(1, 2);
  await openings.run("a", ok);
  await assert.rejects(openings.run("a", ok), /This network/);
  await openings.run("b", ok);
  await assert.rejects(openings.run("c", ok), /its limit/);
});

test("a failed opening uses up nothing", async () => {
  const openings = new Openings(1, 1);
  await assert.rejects(openings.run("a", broken), /faucet down/);
  assert.equal(await openings.run("a", ok), "opened");
});

test("a visitor refused by the overall limit keeps their own place", async () => {
  const openings = new Openings(1, 1);
  await openings.run("a", ok);
  await assert.rejects(openings.run("b", ok), /its limit/);
  openings.overall.undo("all");
  assert.equal(await openings.run("b", ok), "opened");
});
