// Shows on testnet that a contract can run a restricted asset: it approves,
// mints to, freezes and claws back from another contract.
import path from "node:path";
import {
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Operation,
} from "@stellar/stellar-sdk";
import { ROOT_DIR, UNIT } from "./lib/config.mjs";
import { fundWithFriendbot, newKeys } from "./lib/keys.mjs";
import {
  arg,
  call,
  connect,
  deployContract,
  deploySac,
  preview,
  read,
  submit,
  uploadWasm,
} from "./lib/tx.mjs";

const WASM = path.join(
  ROOT_DIR,
  "workbench/spike/target/wasm32v1-none/release",
);

function expect(condition, message) {
  if (!condition) throw new Error(`Expected: ${message}`);
  console.log(`   ok: ${message}`);
}

const server = await connect();
const { issuer, deployer } = newKeys(["issuer", "deployer"]);
await fundWithFriendbot(issuer.publicKey());
await fundWithFriendbot(deployer.publicKey());
const asset = new Asset("EKPROOF", issuer.publicKey());
console.log("issuer", issuer.publicKey());

const send = async (label, signer, op, options) => {
  const res = await submit(server, signer, op, options);
  console.log(`${label}: ${res.hash} ${res.status}`);
  return res;
};

await send(
  "set issuer flags",
  issuer,
  Operation.setOptions({
    setFlags: AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag,
  }),
);
const sac = await deploySac(server, deployer, asset);
console.log(`deploy asset contract: ${sac.hash} ${sac.contractId}`);

const adminWasm = await uploadWasm(server, deployer, path.join(WASM, "spike_admin.wasm"));
console.log(`upload admin code: ${adminWasm.hash ?? "already on the network"}`);
const holderWasm = await uploadWasm(server, deployer, path.join(WASM, "spike_holder.wasm"));
console.log(`upload holder code: ${holderWasm.hash ?? "already on the network"}`);
const admin = await deployContract(server, deployer, adminWasm.wasmHash);
console.log(`deploy admin: ${admin.hash} ${admin.contractId}`);
const holder = await deployContract(server, deployer, holderWasm.wasmHash);
console.log(`deploy holder: ${holder.hash} ${holder.contractId}`);
const recipient = await deployContract(server, deployer, holderWasm.wasmHash);
console.log(`deploy recipient: ${recipient.hash} ${recipient.contractId}`);

const token = arg.address(sac.contractId);
const held = arg.address(holder.contractId);
const other = arg.address(recipient.contractId);
const balance = () => read(server, sac.contractId, "balance", [held]);
const asAdmin = (method, ...args) => call(admin.contractId, method, [token, ...args]);

await send(
  "move asset admin to the admin contract",
  issuer,
  call(sac.contractId, "set_admin", [arg.address(admin.contractId)]),
);
expect(
  (await read(server, sac.contractId, "admin")) === admin.contractId,
  "the asset admin is the admin contract",
);

/** Records an expected refusal on chain, using the footprint of a similar call. */
async function refused(label, op, similar) {
  const sim = await preview(server, deployer.publicKey(), op);
  expect(sim.error, `${label} is refused in simulation`);
  console.log(`   simulation: ${sim.error.split("\n").slice(0, 12).join("\n   ")}`);
  const res = await send(label, deployer, op, {
    allowFailure: true,
    sorobanData: similar,
  });
  console.log(`   on chain: ${res.reason}`);
  expect(res.status === "FAILED", `${label} is refused on chain`);
}

async function footprintOf(op) {
  const sim = await preview(server, deployer.publicKey(), op);
  if (sim.error) throw new Error(sim.error);
  const fee = (BigInt(sim.minResourceFee) * 3n) / 2n;
  const { instructions, diskReadBytes, writeBytes } =
    sim.transactionData.build().resources;
  sim.transactionData.setResources(
    instructions * 3 + 2_000_000,
    diskReadBytes * 2 + 2_000,
    writeBytes * 2 + 2_000,
  );
  return { data: sim.transactionData, fee: fee + 5_000_000n };
}

const mint = asAdmin("mint", held, arg.i128(100n * UNIT));
await refused(
  "(a) mint before approval",
  mint,
  await footprintOf(asAdmin("freeze", held)),
);

await send("(b) approve holder", deployer, asAdmin("approve", held));
await send("(b) mint after approval", deployer, mint);
expect((await balance()) === 100n * UNIT, "the holder has 100 shares");
await send("(b) approve recipient", deployer, asAdmin("approve", other));

const move = call(holder.contractId, "send", [token, other, arg.i128(10n * UNIT)]);
const moveFootprint = await footprintOf(move);
await send("(b) approved holder can move shares", deployer, move);
expect((await balance()) === 90n * UNIT, "the holder has 90 shares");

await send("(c) freeze holder", deployer, asAdmin("freeze", held));
expect(
  (await read(server, sac.contractId, "authorized", [held])) === false,
  "the holder is frozen",
);
await refused("(c) move while frozen", move, moveFootprint);
expect((await balance()) === 90n * UNIT, "the holder still has 90 shares");

await send("(d) claw back 40", deployer, asAdmin("clawback", held, arg.i128(40n * UNIT)));
expect((await balance()) === 50n * UNIT, "the holder has 50 shares");
console.log("proof complete");
