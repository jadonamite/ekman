import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { Fund } from "./fund.mjs";

const owner = Keypair.random().publicKey();

/** A fund whose network is a list of deployed contracts. */
function fundWith({ fail = {} } = {}) {
  const fund = new Fund(null, "s".repeat(32), {}, () => {});
  fund.desk = StrKey.encodeContract(Buffer.alloc(32, 1));
  fund.deployed = [];
  fund.has = async (id) => fund.deployed.includes(id);
  fund.deploy = async (who) => {
    if (fail.deploy === "before") throw new Error("deploy");
    fund.deployed.push(fund.addressFor(who));
    if (fail.deploy === "after") throw new Error("deploy");
  };
  fund.send = async (role) => {
    if (fail[role]) throw new Error(role);
  };
  fund.fail = fail;
  return fund;
}

test("each owner has one address, and different owners have different ones", () => {
  const fund = fundWith();
  assert.ok(StrKey.isValidContract(fund.addressFor(owner)));
  assert.equal(fund.addressFor(owner), fundWith().addressFor(owner));
  assert.notEqual(fund.addressFor(owner), fund.addressFor(Keypair.random().publicKey()));
});

for (const step of ["deskAdmin", "registry"]) {
  test(`an opening that fails at ${step} is continued, not repeated`, async () => {
    const fund = fundWith({ fail: { [step]: true } });
    await assert.rejects(fund.open(owner));
    assert.equal(fund.treasuryOf(owner), null);
    fund.fail[step] = false;
    const { id } = await fund.open(owner);
    assert.deepEqual(fund.deployed, [id]);
    assert.equal(fund.treasuryOf(owner).id, id);
  });
}

test("a deployment whose answer was lost still counts", async () => {
  const fund = fundWith({ fail: { deploy: "after" } });
  assert.equal((await fund.open(owner)).id, fund.deployed[0]);
  assert.equal(fund.deployed.length, 1);
});

test("a deployment that did not happen fails the opening", async () => {
  await assert.rejects(fundWith({ fail: { deploy: "before" } }).open(owner), /deploy/);
});

test("a failed account setup waits for the deployment and records nothing", async () => {
  const fund = fundWith();
  const slow = fund.deploy;
  fund.deploy = async (who) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return slow(who);
  };
  await assert.rejects(fund.open(owner, undefined, async () => Promise.reject(new Error("faucet"))), /faucet/);
  assert.equal(fund.deployed.length, 1);
  assert.equal(fund.treasuries.size, 0);
  await fund.open(owner);
  assert.equal(fund.deployed.length, 1);
});
