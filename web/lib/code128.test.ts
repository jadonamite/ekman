import assert from "node:assert/strict";
import { test } from "node:test";
import { code128 } from "./code128.ts";

/** Reads the bars back as a string of dark and light modules. */
const modules = (text: string) => {
  const { bars, width } = code128(text);
  const row = Array<string>(width).fill("0");
  for (const { x, width: w } of bars) row.fill("1", x, x + w);
  return row.join("");
};

test("matches a published barcode", () => {
  // "Wikipedia" in set B: start, W, ..., check symbol 88, stop.
  const row = modules("Wikipedia");
  assert.equal(row.length, 11 * 11 + 13);
  assert.equal(row.slice(0, 11), "11010010000");
  assert.equal(row.slice(11, 22), "11101000110");
  assert.equal(row.slice(-24, -13), "11110010010");
  assert.equal(row.slice(-13), "1100011101011");
});

test("different addresses give different bars", () => {
  assert.notEqual(modules("CB37K6EP"), modules("CABCU7JZ"));
  assert.throws(() => code128("é"));
});
