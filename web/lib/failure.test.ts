import assert from "node:assert/strict";
import { test } from "node:test";
import { Failure, isWhy, walletWhy } from "./failure.ts";

test("tells a locked wallet, a declined request and a wallet fault apart", () => {
  assert.equal(walletWhy({ code: -4, message: "The user rejected this request." }, true), "declined");
  assert.equal(walletWhy(undefined, true), "declined");
  assert.equal(walletWhy({ code: -4, message: "The user rejected this request." }, false), "locked");
  assert.equal(walletWhy({ code: -1, message: "The wallet encountered an internal error." }, true), "wallet");
});

test("only an unknown outcome offers another look", async () => {
  assert.equal(new Failure("offline").check, undefined);
  assert.equal(await new Failure("unknown", "Not confirmed.", async () => 7).check?.(), 7);
});

test("accepts only known reasons from the server", () => {
  assert(isWhy("testnet"));
  assert(!isWhy("refused"));
  assert(!isWhy("constructor"));
});
