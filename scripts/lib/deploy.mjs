import path from "node:path";
import {
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Operation,
  nativeToScVal,
} from "@stellar/stellar-sdk";
import { CALENDAR, PASSPHRASE, RPC_URL, UNIT, WASM_DIR } from "./config.mjs";
import { writeDeployment } from "./deployment.mjs";
import { fundWithFriendbot, newKeys, saveKeys } from "./keys.mjs";
import {
  arg,
  call,
  chainTime,
  deployContract,
  deploySac,
  read,
  submit,
  uploadWasm,
} from "./tx.mjs";

export const CASH_CODE = "USDC";
export const SHARE_CODE = "EKFUND";
export const TREASURY_CASH = 250_000n * UNIT;
/** Covers the growth in NAV when shares are redeemed. */
const DESK_CASH = 25_000n * UNIT;
const POLICY = {
  margin: 5_000n * UNIT,
  lead_secs: 300n,
  min_sweep: 1_000n * UNIT,
};

/**
 * Payouts in seconds after the first fund day begins. The second one is paid
 * from redeemed shares, the first from cash kept on hand.
 */
const SCHEDULE = [
  { payee: "supplier", amount: 12_400n, due: 420 },
  { payee: "payroll", amount: 86_250n, due: 690 },
  { payee: "supplier", amount: 9_800n, due: 1_290 },
  { payee: "payroll", amount: 41_500n, due: 1_890 },
  { payee: "contractor", amount: 27_300n, due: 2_790 },
  { payee: "payroll", amount: 38_000n, due: 3_690 },
];

const ROLES = [
  "owner",
  "deskAdmin",
  "keeper",
  "cashIssuer",
  "shareIssuer",
  "payroll",
  "supplier",
  "contractor",
];

const symbolKeys = (fields) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, type]) => [name, ["symbol", type]]),
  );

export const treasuryArgs = ({ owner, cash, share, desk }) => [
  arg.address(owner),
  arg.address(cash),
  arg.address(share),
  arg.address(desk),
  policyArg(POLICY),
];

export function calendarArg(calendar) {
  return nativeToScVal(calendar, {
    type: symbolKeys({
      epoch: "u64",
      day_secs: "u64",
      cutoff_secs: "u64",
      settle_days: "u32",
      closed_mask: "u32",
    }),
  });
}

function policyArg(policy) {
  return nativeToScVal(policy, {
    type: symbolKeys({ margin: "i128", lead_secs: "u64", min_sweep: "i128" }),
  });
}

function check(condition, message) {
  if (!condition) throw new Error(`Deployment check failed: ${message}`);
}

/** Deploys everything with fresh keys, seeds it and writes deployments/<name>.json. */
export async function deployAll(server, name) {
  const transactions = [];
  const step = async (label, promise) => {
    const res = await promise;
    if (res.hash) transactions.push({ label, hash: res.hash });
    console.log(`  ${label}: ${res.hash ?? "already on the network"}`);
    return res;
  };

  console.log("Creating testnet accounts");
  const keys = newKeys(ROLES);
  for (const role of ROLES) await fundWithFriendbot(keys[role].publicKey());
  const id = (role) => keys[role].publicKey();
  const cashAsset = new Asset(CASH_CODE, id("cashIssuer"));
  const shareAsset = new Asset(SHARE_CODE, id("shareIssuer"));

  console.log("Deploying");
  await step(
    "Restrict the fund share: approval, freeze and clawback on",
    submit(
      server,
      keys.shareIssuer,
      Operation.setOptions({
        setFlags: AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag,
      }),
    ),
  );
  for (const payee of ["payroll", "supplier", "contractor"]) {
    await step(
      `Payee ${payee} accepts test dollars`,
      submit(server, keys[payee], Operation.changeTrust({ asset: cashAsset })),
    );
  }
  const cash = await step(
    "Create the test dollar contract",
    deploySac(server, keys.owner, cashAsset),
  );
  const share = await step(
    "Create the fund share contract",
    deploySac(server, keys.deskAdmin, shareAsset),
  );
  const deskCode = await step(
    "Upload the fund desk code",
    uploadWasm(server, keys.deskAdmin, path.join(WASM_DIR, "ekman_desk.wasm")),
  );
  const treasuryCode = await step(
    "Upload the treasury code",
    uploadWasm(server, keys.owner, path.join(WASM_DIR, "ekman_treasury.wasm")),
  );

  // Fund days begin on a whole minute, once setup has had time to finish.
  const epoch = (Math.floor((await chainTime(server)) / 60) + 2) * 60;
  const desk = await step(
    "Deploy the fund desk",
    deployContract(server, keys.deskAdmin, deskCode.wasmHash, [
      arg.address(id("deskAdmin")),
      arg.address(cash.contractId),
      arg.address(share.contractId),
      calendarArg({ epoch: BigInt(epoch), ...CALENDAR }),
      arg.i128(UNIT),
    ]),
  );
  await step(
    "Hand the fund share to the desk",
    submit(
      server,
      keys.shareIssuer,
      call(share.contractId, "set_admin", [arg.address(desk.contractId)]),
    ),
  );
  await step(
    "Open the fund desk",
    submit(server, keys.deskAdmin, call(desk.contractId, "open")),
  );
  const treasury = await step(
    "Deploy the treasury",
    deployContract(
      server,
      keys.owner,
      treasuryCode.wasmHash,
      treasuryArgs({
        owner: id("owner"),
        cash: cash.contractId,
        share: share.contractId,
        desk: desk.contractId,
      }),
    ),
  );
  await step(
    "The fund approves the treasury",
    submit(
      server,
      keys.deskAdmin,
      call(desk.contractId, "approve", [arg.address(treasury.contractId)]),
    ),
  );
  for (const { payee, amount, due } of SCHEDULE) {
    await step(
      `Schedule ${amount} for ${payee}`,
      submit(
        server,
        keys.owner,
        call(treasury.contractId, "add_payout", [
          arg.address(id(payee)),
          arg.i128(amount * UNIT),
          arg.u64(epoch + due),
        ]),
      ),
    );
  }
  const mint = (to, amount) =>
    submit(
      server,
      keys.cashIssuer,
      call(cash.contractId, "mint", [arg.address(to), arg.i128(amount)]),
    );
  await step("Give the fund desk test dollars", mint(desk.contractId, DESK_CASH));
  await step(
    "Give the treasury test dollars",
    mint(treasury.contractId, TREASURY_CASH),
  );
  await step(
    "First sweep",
    submit(server, keys.keeper, call(treasury.contractId, "sweep")),
  );

  const orders = await read(server, treasury.contractId, "open_orders");
  check(orders.length === 1, "the first sweep placed one order");
  check(
    (await read(server, share.contractId, "admin")) === desk.contractId,
    "the desk controls the fund share",
  );

  const deployment = {
    network: "testnet",
    rpcUrl: RPC_URL,
    passphrase: PASSPHRASE,
    treasury: treasury.contractId,
    desk: desk.contractId,
    cash: cash.contractId,
    share: share.contractId,
    cashCode: CASH_CODE,
    shareCode: SHARE_CODE,
    shareIssuer: id("shareIssuer"),
    owner: id("owner"),
    deskAdmin: id("deskAdmin"),
    treasuryWasm: treasuryCode.wasmHash.toString("hex"),
    deskWasm: deskCode.wasmHash.toString("hex"),
    deployedAt: new Date().toISOString(),
    transactions,
  };
  saveKeys(name, keys);
  console.log(`Wrote ${writeDeployment(name, deployment)}`);
  return deployment;
}
