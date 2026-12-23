import assert from "node:assert/strict";
import { test } from "node:test";
import { buckets, dotsFor, dotValue, GLYPH_ROWS, stackDots, textDots } from "./dots.ts";

const flow = {
  start: 0,
  end: 100,
  now: 0,
  cash: { from: 100, steps: [{ t: 25, v: 20 }] },
  fund: { from: 0, steps: [{ t: 50, v: 80 }] },
  payouts: [{ id: "1", t: 25, amount: 5, missing: 0 }],
};

test("text is laid out one column apart and padded to the least width", () => {
  assert.equal(textDots("12").cols, 11);
  const { cols, dots } = textDots("1:0", "ink", 20);
  assert.equal(cols, 20);
  assert.equal(dots.length, 20 * GLYPH_ROWS);
});

test("one dot is a round amount that lets the largest value fit", () => {
  assert.equal(dotValue(250_000, 84), 3_000);
  assert.equal(dotValue(100, 100), 1);
  assert.equal(dotValue(0, 10), 1);
  for (const max of [3, 777, 12_345, 9e8]) assert.ok(max / dotValue(max, 11) <= 11 + 1e-6);
  assert.equal(dotsFor(1, 5_000), 1);
  assert.equal(dotsFor(0, 5_000), 0);
});

test("each stretch shows its closing balance, and every payout lands in one stretch", () => {
  const list = buckets(flow, 4);
  assert.deepEqual(list.map((b) => b.cash), [20, 20, 20, 20]);
  assert.deepEqual(list.map((b) => b.fund), [0, 80, 80, 80]);
  assert.deepEqual(list.map((b) => b.payouts.length), [1, 0, 0, 0]);
});

test("columns stack cash below fund shares and mark payouts on the first row", () => {
  const { dots, per } = stackDots(buckets(flow, 4), 13, null);
  assert.equal(per, 10);
  const column = (c: number) => Array.from({ length: 13 }, (_, r) => dots[r * 4 + c]);
  assert.equal(column(0)[0], "ink");
  assert.equal(column(1).filter((d) => d === "cash").length, 2);
  assert.equal(column(1).filter((d) => d === "shares").length, 8);
  assert.equal(column(1)[12], "cash");
});
