import assert from "node:assert/strict";
import test from "node:test";
import { Account, Address, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder } from "@stellar/stellar-sdk";
// @ts-expect-error The service is plain JavaScript.
import { bumpBaseFee } from "../../scripts/lib/sponsor.mjs";
import { feeBump } from "./fee-bump.ts";

test("the browser and the service build the same fee-bump for a contract call", () => {
  const owner = Keypair.random();
  const sponsor = Keypair.random();
  const inner = new TransactionBuilder(new Account(owner.publicKey(), "1"), { fee: "100000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeContractFunction({ contract: Address.contract(Buffer.alloc(32, 3)).toString(), function: "sweep", args: [] }))
    .setSorobanData(new SorobanDataBuilder().setResourceFee(12_345).build())
    .setTimeout(90)
    .build();
  inner.sign(owner);
  const browser = feeBump(inner, sponsor.publicKey(), Networks.TESTNET);
  const service = TransactionBuilder.buildFeeBumpTransaction(sponsor, bumpBaseFee(inner), inner, Networks.TESTNET);
  service.sign(sponsor);
  assert.equal(bumpBaseFee(inner), "100000");
  assert.equal(Buffer.from(browser.hash()).toString("hex"), Buffer.from(service.hash()).toString("hex"));
  assert.equal(browser.fee, String(2 * 100_000 + 12_345));
});

test("the browser signs the same texts the service checks", async () => {
  // @ts-expect-error The service is plain JavaScript.
  const service = await import("../../scripts/lib/proof.mjs");
  const { alertsMessage, nameMessage } = await import("./signed-requests.ts");
  assert.equal(alertsMessage("C1", "a@b.co", 5), service.alertsMessage("C1", "a@b.co", 5));
  assert.equal(nameMessage("C1", "acme", 5), service.nameMessage("C1", "acme", 5));
});
