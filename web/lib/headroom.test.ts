import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Asset, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder } from "@stellar/stellar-sdk";
import { withHeadroom } from "./headroom.ts";

test("raises the limits and keeps everything else", () => {
  const source = Keypair.random().publicKey();
  const tx = new TransactionBuilder(new Account(source, "7"), {
    fee: "100000",
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: 2_000_000_000 },
    sorobanData: new SorobanDataBuilder().setResources(841_111, 0, 1_024).setResourceFee("130583").build(),
  })
    .addOperation(Operation.createStellarAssetContract({ asset: new Asset("USDC", source) }))
    .build();
  const roomy = withHeadroom(tx);
  const envelope = roomy.toEnvelope();
  assert(envelope.type === "envelopeTypeTx" && envelope.value.tx.ext.type === "sorobanData");
  const { resources, resourceFee } = envelope.value.tx.ext.value;

  // One history entry took a real call from 1,024 to 1,140 bytes.
  assert(resources.writeBytes >= 1_140);
  assert(resources.instructions > 841_111);
  assert.equal(BigInt(roomy.fee), 100_000n + resourceFee);
  assert.equal(roomy.sequence, tx.sequence);
  assert.equal(roomy.timeBounds?.maxTime, tx.timeBounds?.maxTime);
  assert.equal(roomy.operations.length, 1);
});
