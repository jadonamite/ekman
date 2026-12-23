import {
  Address,
  Operation,
  SorobanDataBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { price, read, submit, withRetry } from "./tx.mjs";

const LEDGERS_PER_DAY = 17_280;
const PENDING = 0;

export const toDays = (ledgers) => ledgers / LEDGERS_PER_DAY;

const symbol = (name) => xdr.ScVal.scvSymbol(name);
const address = (id) => Address.fromString(id).toScVal();

function dataKey(contract, key) {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

const storageKey = (contract, name, ...values) =>
  dataKey(contract, xdr.ScVal.scvVec([symbol(name), ...values]));
const instanceKey = (contract) =>
  dataKey(contract, xdr.ScVal.scvLedgerKeyContractInstance());
const codeKey = (hash) =>
  xdr.LedgerKey.contractCode(
    new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, "hex") }),
  );

/** Every ledger entry the contracts need to keep working. */
async function requiredEntries(server, d) {
  const entries = [
    ["Treasury code", codeKey(d.treasuryWasm)],
    ["Fund desk code", codeKey(d.deskWasm)],
    ["Treasury instance", instanceKey(d.treasury)],
    ["Fund desk instance", instanceKey(d.desk)],
    ["Test dollar instance", instanceKey(d.cash)],
    ["Fund share instance", instanceKey(d.share)],
    ["Treasury payouts", storageKey(d.treasury, "Payouts")],
    ["Treasury open orders", storageKey(d.treasury, "Orders")],
    ["Treasury history", storageKey(d.treasury, "History")],
    ["Fund desk order list", storageKey(d.desk, "InvestorOrders", address(d.treasury))],
    ["Treasury cash balance", storageKey(d.cash, "Balance", address(d.treasury))],
    ["Fund desk cash balance", storageKey(d.cash, "Balance", address(d.desk))],
    ["Treasury share balance", storageKey(d.share, "Balance", address(d.treasury))],
    ["Fund desk share balance", storageKey(d.share, "Balance", address(d.desk))],
  ];
  const orders = await read(server, d.treasury, "open_orders");
  const u64 = (value) => xdr.ScVal.scvU64(BigInt(value));
  for (const order of orders.filter((o) => o.status === PENDING)) {
    entries.push([`Order ${order.id}`, storageKey(d.desk, "Order", u64(order.id))]);
    entries.push([
      `NAV of fund day ${order.dealing_day}`,
      storageKey(d.desk, "Nav", u64(order.dealing_day)),
    ]);
  }
  return entries.map(([label, key]) => ({ label, key }));
}

/** Adds the ledgers each entry has left; null when the network does not list it. */
export async function readLifetimes(server, deployment) {
  const entries = await requiredEntries(server, deployment);
  const id = (key) => key.toXdr("base64");
  const found = new Map();
  const { entries: live, latestLedger } = await withRetry(() =>
    server.getLedgerEntries(...entries.map((e) => e.key)),
  );
  for (const entry of live) {
    found.set(id(entry.key), entry.liveUntilLedgerSeq - latestLedger);
  }
  return entries.map((e) => ({ ...e, left: found.get(id(e.key)) ?? null }));
}

const footprint = (readOnly, readWrite) =>
  new SorobanDataBuilder().setReadOnly(readOnly).setReadWrite(readWrite);

const extension = (key, ledgers) => [
  Operation.extendFootprintTtl({ extendTo: ledgers }),
  { footprint: footprint([key], []) },
];
const restoration = (key) => [
  Operation.restoreFootprint({}),
  { footprint: footprint([], [key]) },
];

export const daysToLedgers = (days) => Math.round(days * LEDGERS_PER_DAY);

/** Price in stroops of the next step for an entry, without sending anything. */
export function priceEntry(server, payer, entry, ledgers) {
  const [op, options] =
    entry.left === null || entry.left < 0
      ? restoration(entry.key)
      : extension(entry.key, ledgers);
  return price(server, payer, op, options);
}

/** Restores an entry when it is archived, then extends it. Returns the hashes. */
export async function keepEntry(server, signer, entry, ledgers) {
  const hashes = [];
  if (entry.left === null || entry.left < 0) {
    const [op, options] = restoration(entry.key);
    hashes.push((await submit(server, signer, op, options)).hash);
  }
  const [op, options] = extension(entry.key, ledgers);
  hashes.push((await submit(server, signer, op, options)).hash);
  return hashes;
}

/** True when an entry could not be restored because nothing was ever stored there. */
export const neverStored = (err) =>
  /Missing entry to restore/i.test(err.detail ?? err.message);
