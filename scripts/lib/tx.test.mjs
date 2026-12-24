import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Keypair, Operation } from "@stellar/stellar-sdk";
import { submit } from "./tx.mjs";

const signer = Keypair.random();
const op = Operation.manageData({ name: "a", value: "b" });

/** A network that answers each transaction with the next result. */
function networkWith(results) {
  const sent = new Set();
  return {
    sent,
    getAccount: async () => new Account(signer.publicKey(), String(sent.size)),
    sendTransaction: async (tx) => {
      sent.add(Buffer.from(tx.hash()).toString("hex"));
      return { status: "PENDING" };
    },
    getTransaction: async () => {
      const failed = results[sent.size - 1];
      return failed ? { status: "FAILED", resultXdr: failed } : { status: "SUCCESS" };
    },
  };
}

const outgrown = { error: "storage exceeded_limit, outside of the footprint" };

test("a transaction overtaken by another one is prepared again and sent", async () => {
  const network = networkWith([outgrown, null]);
  assert.equal((await submit(network, signer, op)).status, "SUCCESS");
  assert.equal(network.sent.size, 2);
});

test("it is not sent for ever", async () => {
  const network = networkWith([outgrown, outgrown, outgrown, outgrown, null]);
  await assert.rejects(submit(network, signer, op), /exceeded_limit/);
  assert.equal(network.sent.size, 4);
});

test("any other failure is final", async () => {
  const network = networkWith([{ error: "trapped" }, null]);
  await assert.rejects(submit(network, signer, op), /trapped/);
  assert.equal(network.sent.size, 1);
});
