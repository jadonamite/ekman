import assert from "node:assert/strict";
import test from "node:test";
import { Account, Address, Asset, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal } from "@stellar/stellar-sdk";
import { compose, maskEmail, validEmail } from "./mail.mjs";
import { validName } from "./names.mjs";
import { Sealer, Tokens, alertsMessage, checkSigned } from "./proof.mjs";
import { MAX_FEE, bumpBaseFee, refuseToSponsor } from "./sponsor.mjs";

const SEED = "x".repeat(40);
const owner = Keypair.random();
const treasury = Address.contract(Buffer.alloc(32, 7)).toString();
const cash = Address.contract(Buffer.alloc(32, 9)).toString();
const cashAsset = new Asset("USDC", Keypair.random().publicKey());
const ctx = { ownerTreasury: (o) => (o === owner.publicKey() ? treasury : null), cash, cashAsset };

const txWith = (op, fee = "100000", source = owner.publicKey()) =>
  new TransactionBuilder(new Account(source, "1"), { fee, networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(90).build();

test("a signed request is checked against the owner and its age", () => {
  const at = Math.floor(Date.now() / 1000);
  const message = alertsMessage(treasury, "a@b.co", at);
  const signature = Buffer.from(owner.signMessage(message)).toString("base64");
  assert.doesNotThrow(() => checkSigned(owner.publicKey(), message, at, signature));
  assert.throws(() => checkSigned(Keypair.random().publicKey(), message, at, signature), /signature/);
  assert.throws(() => checkSigned(owner.publicKey(), message, at - 3600, signature, at), /expired/);
  assert.throws(() => checkSigned(owner.publicKey(), alertsMessage(treasury, "c@d.co", at), at, signature), /signature/);
});

test("link tokens refuse tampering and expiry", () => {
  const tokens = new Tokens(SEED);
  const token = tokens.make({ t: treasury, e: "a@b.co", k: "on", x: 2000 });
  assert.equal(tokens.read(token, 1000).e, "a@b.co");
  assert.equal(tokens.read(token, 3000), null);
  assert.equal(new Tokens("y".repeat(40)).read(token, 1000), null);
  assert.equal(tokens.read(`${token.split(".")[0]}x.${token.split(".")[1]}`, 1000), null);
});

test("a sealed email of the longest allowed size fits two data entries", () => {
  const sealer = new Sealer(SEED);
  const email = `${"a".repeat(60)}@test.co`;
  assert.ok(validEmail(email));
  const sealed = sealer.seal(email);
  assert.ok(sealed.toString("base64").length <= 128);
  assert.equal(sealer.open(sealed), email);
  assert.equal(new Sealer("z".repeat(40)).open(sealed), null);
});

test("every alert carries a one-click stop", () => {
  const message = compose({ subject: "s", lines: ["<b>hi</b>"], stop: { page: "https://x/stop?t=1", post: "https://x/api/stop?t=1" } });
  assert.equal(message.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.match(message.html, /&lt;b&gt;hi/);
  assert.match(message.text, /Stop these emails: https:\/\/x\/stop/);
  assert.throws(() => compose({ subject: "s", lines: [] }));
  assert.equal(maskEmail("jadon@example.com"), "ja***@example.com");
  assert.equal(validEmail("not an email"), false);
});

test("payment names", () => {
  assert.ok(validName("acme-payroll"));
  for (const bad of ["ab", "Acme", "-acme", "ekman", "a*b", "x".repeat(33)]) assert.equal(validName(bad), false, bad);
});

test("only an owner's actions on their own treasury are sponsored", () => {
  const onTreasury = Operation.invokeContractFunction({ contract: treasury, function: "sweep", args: [] });
  assert.equal(refuseToSponsor(txWith(onTreasury), ctx), null);
  assert.match(refuseToSponsor(txWith(onTreasury, "100000", Keypair.random().publicKey()), ctx), /owners/);
  const other = Operation.invokeContractFunction({ contract: cash, function: "approve", args: [] });
  assert.match(refuseToSponsor(txWith(other), ctx), /own treasury/);
  const deposit = (to) =>
    Operation.invokeContractFunction({
      contract: cash,
      function: "transfer",
      args: [nativeToScVal(owner.publicKey(), { type: "address" }), nativeToScVal(to, { type: "address" }), nativeToScVal(1n, { type: "i128" })],
    });
  assert.equal(refuseToSponsor(txWith(deposit(treasury)), ctx), null);
  assert.match(refuseToSponsor(txWith(deposit(Keypair.random().publicKey())), ctx), /own treasury/);
  assert.equal(refuseToSponsor(txWith(Operation.changeTrust({ asset: cashAsset })), ctx), null);
  assert.match(refuseToSponsor(txWith(Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: "1" })), ctx), /treasury actions/);
  assert.match(refuseToSponsor(txWith(onTreasury, String(MAX_FEE + 1n)), ctx), /costs more/);
});

test("a fee-bump built twice from the same signed action has the same hash", () => {
  const inner = txWith(Operation.invokeContractFunction({ contract: treasury, function: "sweep", args: [] }));
  inner.sign(owner);
  const fee = bumpBaseFee(inner);
  assert.equal(fee, "100000");
  const sponsor = Keypair.random();
  const a = TransactionBuilder.buildFeeBumpTransaction(sponsor.publicKey(), fee, inner, Networks.TESTNET);
  const b = TransactionBuilder.buildFeeBumpTransaction(sponsor, fee, inner, Networks.TESTNET);
  b.sign(sponsor);
  assert.equal(Buffer.from(a.hash()).toString("hex"), Buffer.from(b.hash()).toString("hex"));
});
