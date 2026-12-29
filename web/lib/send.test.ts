import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { sendAndWait } from "./send.ts";

mock.method(console, "error", () => {});

/** A network that gives the listed answers in turn; an Error stands for a lost reply. */
function network(sends: (string | Error)[], looks: string[]) {
  const next = <T>(list: T[]) => (list.length > 1 ? list.shift()! : list[0]);
  return {
    sendTransaction: async () => {
      const answer = next(sends);
      if (answer instanceof Error) throw answer;
      return { status: answer };
    },
    getTransaction: async () => ({ status: next(looks), latestLedgerCloseTime: 100 }),
  } as never;
}

const tx = {} as never;
const quick = { hash: "h", expires: 1_000, waitMs: 500, resendMs: 0, pauseMs: 1 };

test("a rejection of the first send is final", async () => {
  assert.equal(await sendAndWait(network(["ERROR"], ["NOT_FOUND"]), tx, quick), "refused");
});

test("after a lost reply, an error on the resend does not say the network refused", async () => {
  const server = network([new Error("timed out"), "ERROR"], ["NOT_FOUND", "SUCCESS"]);
  assert.equal(await sendAndWait(server, tx, quick), "done");
});

test("a transaction that failed, expired or is still unknown says so", async () => {
  assert.equal(await sendAndWait(network(["PENDING"], ["FAILED"]), tx, quick), "failed");
  assert.equal(await sendAndWait(network(["PENDING"], ["NOT_FOUND"]), tx, { ...quick, expires: 50 }), "expired");
  assert.equal(await sendAndWait(network([new Error("down")], ["NOT_FOUND"]), tx, { ...quick, waitMs: 20 }), "unconfirmed");
});
