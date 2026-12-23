import assert from "node:assert/strict";
import { test } from "node:test";
import { splitCash, splitDots } from "./cash-split.ts";

const count = (dots: unknown[], tone: unknown) => dots.filter((d) => d === tone).length;

test("cash above the reserve is spare, and cash below it leaves a gap", () => {
  assert.deepEqual(splitCash(100n, 60n), { needed: 60n, spare: 40n, missing: 0n });
  assert.deepEqual(splitCash(60n, 60n), { needed: 60n, spare: 0n, missing: 0n });
  assert.deepEqual(splitCash(10n, 60n), { needed: 10n, spare: 0n, missing: 50n });
  assert.deepEqual(splitCash(0n, 0n), { needed: 0n, spare: 0n, missing: 0n });
});

test("dots fill columns from the left in proportion", () => {
  const { dots, per } = splitDots({ needed: 6, spare: 3, missing: 0 }, 5, 2);
  assert.equal(per, 1);
  assert.deepEqual(dots.slice(0, 5), ["cash", "cash", "cash", "cash/0.4", "cash/0.4"]);
  assert.deepEqual(dots.slice(5), ["cash", "cash", "cash", "cash/0.4", undefined]);
});

test("a tiny part still shows one dot, and a missing part is unlit", () => {
  const spare = splitDots({ needed: 1e6, spare: 0.01, missing: 0 }, 35, 7).dots;
  assert.equal(count(spare, "cash/0.4"), 1);
  const gap = splitDots({ needed: 0.01, spare: 0, missing: 1e6 }, 35, 7).dots;
  assert.equal(count(gap, "cash"), 1);
  assert.ok(count(gap, null) > 100);
});

test("the parts never overflow the grid", () => {
  for (let a = 0; a <= 1000; a++) {
    assert.equal(splitDots({ needed: a, spare: 1000 - a, missing: 0 }, 35, 7).dots.length, 245);
    assert.equal(splitDots({ needed: a, spare: 0, missing: 244.4 - a / 5 }, 35, 7).dots.length, 245);
  }
});
