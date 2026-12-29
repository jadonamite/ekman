import crypto from "node:crypto";
import fs from "node:fs";
import {
  Account,
  Address,
  Contract,
  Operation,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { PASSPHRASE, RPC_URL } from "./config.mjs";
import { fundWithFriendbot, newKeys } from "./keys.mjs";

const XLM = 10_000_000n;
const UINT32_MAX = 4_294_967_295n;
const INCLUSION_FEE = 100_000n;
const SOROBAN_OPS = new Set([
  "invokeHostFunction",
  "extendFootprintTtl",
  "restoreFootprint",
]);
const TX_LIFETIME_SECS = 45;
/** No single transaction may cost more than this. */
const MAX_FEE = 100_000n * XLM;
/** Kept on an account after paying a fee. */
const MIN_BALANCE = 100n * XLM;
/** Extra faucet accounts one run may use to pay fees. */
const MAX_TOP_UPS = 10;
/** When each top-up was made. The limit is per hour, so a long-running service recovers. */
let topUps = [];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Connects to an RPC server and refuses anything that is not testnet. */
export async function connect(rpcUrl = RPC_URL) {
  const server = new rpc.Server(rpcUrl, {
    allowHttp: rpcUrl.startsWith("http://"),
    timeout: 20_000,
  });
  const network = await withRetry(() => server.getNetwork());
  if (network.passphrase !== PASSPHRASE) {
    throw new Error(`${rpcUrl} is not a Stellar testnet RPC server`);
  }
  return server;
}

function isTransient(err) {
  const status = err?.response?.status ?? err?.status;
  if (status === 429 || status >= 500) return true;
  return /fetch failed|network error|timed? ?out|TRY_AGAIN_LATER|ECONN|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|status code (429|5\d\d)/i.test(
    `${err?.code ?? ""} ${err?.message ?? err}`,
  );
}

export async function withRetry(fn, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || !isTransient(err)) throw err;
      await sleep(800 * attempt + Math.random() * 300);
    }
  }
}

/** Conversions from plain values to contract arguments. */
export const arg = {
  address: (value) => Address.fromString(value).toScVal(),
  i128: (value) => nativeToScVal(BigInt(value), { type: "i128" }),
  u64: (value) => nativeToScVal(BigInt(value), { type: "u64" }),
};

export function call(contract, method, args = []) {
  return Operation.invokeContractFunction({ contract, function: method, args });
}

/** Time of the latest closed ledger, which is what contracts see. */
export async function chainTime(server) {
  return Number((await withRetry(() => server.getLatestLedger())).closeTime);
}

export async function nativeBalance(server, publicKey) {
  return (await withRetry(() => server.getAccountEntry(publicKey))).balance;
}

/** Raises an account to `target` stroops by merging fresh faucet accounts into it. */
export async function topUp(server, publicKey, target) {
  let balance = BigInt(await nativeBalance(server, publicKey));
  while (balance < target) {
    topUps = topUps.filter((at) => at > Date.now() - 3_600_000);
    if (topUps.length >= MAX_TOP_UPS) {
      throw new Error(`The testnet faucet was used ${topUps.length} times for fees in the last hour; stopping here`);
    }
    topUps.push(Date.now());
    const { helper } = newKeys(["helper"]);
    await fundWithFriendbot(helper.publicKey());
    await submit(
      server,
      helper,
      Operation.accountMerge({ destination: publicKey }),
    );
    balance = BigInt(await nativeBalance(server, publicKey));
  }
}

function contractError(simulationError) {
  const text = String(simulationError);
  const err = new Error(text.split("\n")[0].trim());
  err.detail = text;
  const code = /Error\(Contract, #(\d+)\)/.exec(text);
  if (code) err.contractCode = Number(code[1]);
  return err;
}

async function simulate(server, tx) {
  const sim = await withRetry(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw contractError(sim.error);
  return sim;
}

/** The reasons a failed transaction gives in its result and diagnostic events. */
export function failureReason(result) {
  const parts = [JSON.stringify(result.resultXdr)];
  for (const event of result.diagnosticEventsXdr ?? []) {
    const { topics, data } = event.event.body.value;
    const decoded = topics.map((topic) => describe(topic));
    if (decoded[0] === "error") {
      parts.push(`${decoded.slice(1).join(" ")} ${describe(data)}`);
    }
  }
  return parts.join(" | ");
}

function describe(value) {
  return JSON.stringify(value.type === "scvError" ? value : scValToNative(value), (_, v) =>
    typeof v === "bigint" ? v.toString() : v,
  ).replaceAll('"', "");
}

/** Rebuilds a transaction around `op` with contract data attached. */
function withData(tx, op, data) {
  if (!data) return tx;
  return TransactionBuilder.cloneFrom(tx, { sorobanData: data.build() })
    .clearOperations()
    .addOperation(op)
    .build();
}

/**
 * Builds and signs one transaction. Resource fees above the 32-bit limit of a
 * plain transaction are carried by a fee bump from the same account.
 */
async function buildSigned(server, signer, op, { deadline, sorobanData, footprint }) {
  const source = signer.publicKey();
  const account = await withRetry(() => server.getAccount(source));
  const now = Math.floor(Date.now() / 1000);
  const maxTime = Math.min(now + TX_LIFETIME_SECS, deadline ?? Infinity);
  let tx = new TransactionBuilder(account, {
    fee: INCLUSION_FEE.toString(),
    networkPassphrase: PASSPHRASE,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(op)
    .build();

  let resourceFee = 0n;
  if (SOROBAN_OPS.has(op.body.type)) {
    let data;
    if (sorobanData) {
      data = sorobanData.data;
      resourceFee = sorobanData.fee;
    } else {
      const sim = await simulate(server, withData(tx, op, footprint));
      data = sim.transactionData;
      // Rent can rise between simulation and inclusion; the unused part is refunded.
      resourceFee = (BigInt(sim.minResourceFee) * 115n) / 100n;
      if (sim.result?.auth?.length) {
        op = Operation.invokeHostFunction({ func: op.body.value.hostFunction, auth: sim.result.auth });
      }
    }
    tx = withData(tx, op, data.setResourceFee(0));
    // The fee is set afterwards because the builder refuses values above 32 bits.
    const envelope = tx.toEnvelope();
    envelope.value.tx.ext.value.resourceFee = resourceFee;
    const total = INCLUSION_FEE + resourceFee;
    if (total <= UINT32_MAX) envelope.value.tx.fee = Number(total);
    tx = new Transaction(envelope, PASSPHRASE);
  }
  if (resourceFee > MAX_FEE) {
    throw new Error(`Refusing a fee of ${resourceFee / XLM} test XLM`);
  }
  if (resourceFee > XLM) {
    await topUp(server, source, resourceFee + MIN_BALANCE);
  }
  tx.sign(signer);
  if (INCLUSION_FEE + resourceFee > UINT32_MAX) {
    tx = TransactionBuilder.buildFeeBumpTransaction(
      signer,
      INCLUSION_FEE.toString(),
      tx,
      PASSPHRASE,
    );
    tx.sign(signer);
  }
  return { tx, maxTime };
}

/**
 * Sends one transaction and waits for its result. Returns null when it can no
 * longer be included, which is the only case where sending a new one is safe.
 */
async function sendAndWait(server, tx, maxTime) {
  const hash = Buffer.from(tx.hash()).toString("hex");
  const giveUp = Date.now() + 180_000;
  let accepted = false;
  let uncertain = false;
  while (Date.now() < giveUp) {
    try {
      if (!accepted) {
        const sent = await server.sendTransaction(tx);
        if (sent.status === "PENDING" || sent.status === "DUPLICATE") {
          accepted = true;
        } else if (sent.status === "ERROR" && !uncertain) {
          const reason = JSON.stringify(sent.errorResult ?? "no result");
          if (/tx_?bad_?seq|tx_?too_?late/i.test(reason)) return null;
          throw Object.assign(new Error(`Rejected: ${reason}`), { rejected: true });
        }
      }
      const result = await server.getTransaction(hash);
      if (result.status !== "NOT_FOUND") return { hash, result };
      if (Number(result.latestLedgerCloseTime) > maxTime) return null;
    } catch (err) {
      if (err.rejected) throw err;
      uncertain = true;
    }
    await sleep(1500);
  }
  throw Object.assign(new Error(`No answer about transaction ${hash}; it may or may not be on chain`), { hash });
}

/**
 * A transaction may only touch what its simulation touched. It fails when the contract's
 * state changed in between, for example because a deposit landed, and a new simulation fixes it.
 */
const OUTGROWN = /exceeded_?limit/i;

/**
 * Submits one operation and returns { hash, returnValue }. With `allowFailure`
 * a transaction that fails on chain is returned with its `reason` instead of thrown.
 */
export async function submit(server, signer, op, options = {}) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const { tx, maxTime } = await buildSigned(server, signer, op, options);
    const done = await sendAndWait(server, tx, maxTime);
    if (!done) {
      if (options.deadline && Date.now() / 1000 > options.deadline - 5) break;
      continue;
    }
    const { hash, result } = done;
    if (result.status === "SUCCESS") {
      return {
        hash,
        status: result.status,
        returnValue: result.returnValue
          ? scValToNative(result.returnValue)
          : undefined,
      };
    }
    const reason = failureReason(result);
    if (options.allowFailure) return { hash, status: result.status, reason };
    if (OUTGROWN.test(reason) && !options.sorobanData && !options.footprint && attempt < 4) continue;
    throw Object.assign(new Error(`Transaction ${hash} failed: ${reason}`), { hash });
  }
  throw new Error("The transaction was not included in time");
}

const VIEW_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Calls a read-only contract method without signing anything. */
export async function read(server, contract, method, args = []) {
  const tx = new TransactionBuilder(new Account(VIEW_ACCOUNT, "0"), {
    fee: "100",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(call(contract, method, args))
    .setTimeout(0)
    .build();
  const sim = await simulate(server, tx);
  return sim.result?.retval ? scValToNative(sim.result.retval) : undefined;
}

/** Simulates an operation and returns its footprint, fee and any refusal. */
export async function preview(server, publicKey, op) {
  const account = await withRetry(() => server.getAccount(publicKey));
  const tx = new TransactionBuilder(account, {
    fee: "100",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(0)
    .build();
  return withRetry(() => server.simulateTransaction(tx));
}

/** Resource fee in stroops that an operation would need now. */
export async function price(server, publicKey, op, { footprint } = {}) {
  const account = await withRetry(() => server.getAccount(publicKey));
  const tx = new TransactionBuilder(account, {
    fee: "100",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(0)
    .build();
  return BigInt((await simulate(server, withData(tx, op, footprint))).minResourceFee);
}

/** Uploads contract code unless the network already has it. */
export async function uploadWasm(server, signer, wasmPath) {
  const wasm = fs.readFileSync(wasmPath);
  const wasmHash = crypto.createHash("sha256").update(wasm).digest();
  try {
    await withRetry(() => server.getContractWasmByHash(wasmHash));
    return { hash: null, wasmHash };
  } catch (err) {
    if (isTransient(err)) throw err;
  }
  const { hash } = await submit(
    server,
    signer,
    Operation.uploadContractWasm({ wasm }),
  );
  return { hash, wasmHash };
}

export async function deployContract(server, signer, wasmHash, constructorArgs = [], salt = crypto.randomBytes(32)) {
  const { hash, returnValue } = await submit(
    server,
    signer,
    Operation.createCustomContract({
      address: Address.fromString(signer.publicKey()),
      wasmHash,
      constructorArgs,
      salt,
    }),
  );
  return { hash, contractId: String(returnValue) };
}

export async function hasContract(server, id) {
  const { entries } = await withRetry(() => server.getLedgerEntries(new Contract(id).getFootprint()));
  return entries.length > 0;
}

/** Deploys the Stellar Asset Contract of a classic asset. */
export async function deploySac(server, signer, asset) {
  const { hash } = await submit(
    server,
    signer,
    Operation.createStellarAssetContract({ asset }),
  );
  return { hash, contractId: asset.contractId(PASSPHRASE) };
}
