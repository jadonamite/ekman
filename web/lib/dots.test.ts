import assert from "node:assert/strict";
import { test } from "node:test";
import { bandDots, buckets, dotsFor, dotValue, GLYPH_ROWS, partDots, textDots } from "./dots.ts";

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

const column = (dots: unknown[], cols: number, c: number) => dots.filter((d, i) => d && i % cols === c);

test("the top dot shows how full it is, in quarters", () => {
  assert.deepEqual(partDots(20, 10), [1, 1]);
  assert.deepEqual(partDots(25, 10), [1, 1, 0.5]);
  assert.deepEqual(partDots(0.01, 10), [0.3]);
  assert.deepEqual(partDots(0, 10), []);
});

test("5,002 and 10,887 look different when the peak is 245,000", () => {
  const { dots, per } = bandDots([245_000, 5_002, 10_887].map((amount) => ({ amount })), "cash", 9, null);
  assert.equal(per, 30_000);
  assert.deepEqual(column(dots, 3, 1), ["cash/0.30"]);
  assert.deepEqual(column(dots, 3, 2), ["cash/0.50"]);
});

test("each band has its own scale, and an empty one has none", () => {
  const list = buckets(flow, 4);
  assert.equal(bandDots(list.map((b) => ({ amount: b.cash })), "cash", 10, null).per, 2);
  assert.equal(bandDots(list.map((b) => ({ amount: b.fund })), "shares", 10, null).per, 8);
  assert.equal(bandDots([{ amount: 0 }], "ink", 10, null).per, null);
});

test("the missing part of a payout is critical, on top of the part that is met", () => {
  const { dots } = bandDots([{ amount: 50, missing: 20 }, { amount: 50, missing: 50 }, { amount: 30, missing: 1 }], "ink", 5, null);
  assert.deepEqual(column(dots, 3, 0), ["critical", "critical", "ink", "ink", "ink"]);
  assert.deepEqual(column(dots, 3, 1), Array(5).fill("critical"));
  assert.deepEqual(column(dots, 3, 2), ["critical", "ink", "ink"]);
});

test("columns that are not being read are dimmed", () => {
  assert.deepEqual(bandDots([{ amount: 1 }, { amount: 1 }], "cash", 1, 0).dots, ["cash", "cash/0.40"]);
});
