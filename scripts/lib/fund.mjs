import crypto from "node:crypto";
import {
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Keypair,
  Operation,
  StrKey,
} from "@stellar/stellar-sdk";
import { CALENDAR, HORIZON_URL, PASSPHRASE, RPC_URL, UNIT } from "./config.mjs";
import {
  CASH_CODE,
  SHARE_CODE,
  TREASURY_CASH,
  calendarArg,
  treasuryArgs,
} from "./deploy.mjs";
import { fundWithFriendbot } from "./keys.mjs";
import { Lanes } from "./lanes.mjs";
import {
  arg,
  call,
  chainTime,
  deployContract,
  deploySac,
  read,
  submit,
  withRetry,
} from "./tx.mjs";

const FUND_CASH = 100_000_000n * UNIT;
const PAYEES = ["payroll", "supplier", "contractor"];
const KEEPERS = 4;
export const KEEPER_ROLES = Array.from({ length: KEEPERS }, (_, i) => `keeper${i}`);
const ROLES = ["registry", "deskAdmin", "opener", "cashIssuer", "shareIssuer", ...PAYEES, ...KEEPER_ROLES];
const DESK_ENTRY = "desk";
const READY_ENTRY = "ready";

/** The same seed always gives the same testnet keys. */
export function keysFrom(seed) {
  if (!seed || seed.length < 32) {
    throw new Error("EKMAN_SEED must be a random text of at least 32 characters");
  }
  return Object.fromEntries(
    ROLES.map((role) => [
      role,
      Keypair.fromRawEd25519Seed(crypto.createHmac("sha256", seed).update(`ekman:${role}`).digest()),
    ]),
  );
}

/** The registry account's data entries: the fund desk, and every treasury with its opening time. */
async function readRegistry(publicKey) {
  return withRetry(async () => {
    const res = await fetch(`${HORIZON_URL}/accounts/${publicKey}`, { signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error(`Horizon answered ${res.status}`), { status: res.status });
    const { data } = await res.json();
    return new Map(Object.entries(data).map(([k, v]) => [k, Buffer.from(v, "base64").toString()]));
  });
}

/**
 * A hosted stand-in fund that opens treasuries for visitors. Its keys come from one seed and
 * its records live on the network, so it can restart anywhere without a database.
 */
export class Fund {
  constructor(server, seed, code, log = console.log) {
    this.server = server;
    this.keys = keysFrom(seed);
    this.code = code;
    this.log = log;
    this.lanes = new Lanes();
    this.treasuries = new Map();
  }

  id(role) {
    return this.keys[role].publicKey();
  }

  /** Sends from one account at a time, so sequence numbers never clash. */
  send(role, op) {
    return this.lanes.run(role, () => submit(this.server, this.keys[role], op));
  }

  record(name, value) {
    return this.send("registry", Operation.manageData({ name, value }));
  }

  mint(to, amount) {
    return this.send("cashIssuer", call(this.cash, "mint", [arg.address(to), arg.i128(amount)]));
  }

  /** Finds the fund this seed owns, or creates it. A start that was cut short is continued. */
  async start() {
    const cashAsset = new Asset(CASH_CODE, this.id("cashIssuer"));
    const shareAsset = new Asset(SHARE_CODE, this.id("shareIssuer"));
    this.cash = cashAsset.contractId(PASSPHRASE);
    this.share = shareAsset.contractId(PASSPHRASE);

    let registry = await readRegistry(this.id("registry"));
    if (!registry?.has(READY_ENTRY)) {
      this.log("Creating the fund");
      for (const role of ROLES) await fundWithFriendbot(this.id(role));
      registry = await readRegistry(this.id("registry"));
      await this.create(registry?.get(DESK_ENTRY), cashAsset, shareAsset);
      registry = await readRegistry(this.id("registry"));
    }
    this.desk ??= registry?.get(DESK_ENTRY);
    if (!this.desk) throw new Error("The fund desk is not on record yet");
    for (const [name, value] of registry ?? []) {
      if (!StrKey.isValidContract(name)) continue;
      const [at, owner] = value.split(" ");
      this.treasuries.set(name, { id: name, owner, at: parseInt(at, 36) });
    }
    this.log(`Fund desk ${this.desk}, ${this.treasuries.size} treasuries`);
  }

  async create(desk, cashAsset, shareAsset) {
    const flags = AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag;
    await this.send("shareIssuer", Operation.setOptions({ setFlags: flags }));
    await Promise.all([
      ...PAYEES.map((payee) => this.send(payee, Operation.changeTrust({ asset: cashAsset }))),
      this.createAsset("cashIssuer", cashAsset, this.cash),
      this.createAsset("shareIssuer", shareAsset, this.share),
    ]);
    if (!desk) {
      const epoch = Math.floor((await chainTime(this.server)) / 60) * 60;
      const made = await this.lanes.run("deskAdmin", () =>
        deployContract(this.server, this.keys.deskAdmin, this.code.desk, [
          arg.address(this.id("deskAdmin")),
          arg.address(this.cash),
          arg.address(this.share),
          calendarArg({ epoch: BigInt(epoch), ...CALENDAR }),
          arg.i128(UNIT),
        ]),
      );
      desk = made.contractId;
      await this.record(DESK_ENTRY, desk);
    }
    this.desk = desk;
    if ((await read(this.server, this.share, "admin")) !== desk) {
      await this.send("shareIssuer", call(this.share, "set_admin", [arg.address(desk)]));
    }
    try {
      await this.send("deskAdmin", call(desk, "open"));
    } catch (err) {
      // Already open: a previous start got this far.
      if (!err.contractCode) throw err;
    }
    await this.mint(desk, FUND_CASH);
    await this.record(READY_ENTRY, "1");
  }

  async createAsset(role, asset, contractId) {
    try {
      await read(this.server, contractId, "decimals");
    } catch {
      await this.lanes.run(role, () => deploySac(this.server, this.keys[role], asset));
    }
  }

  treasuryOf(owner) {
    return [...this.treasuries.values()].findLast((t) => t.owner === owner) ?? null;
  }

  /**
   * Deploys a treasury that `owner` controls, approves it at the fund and gives it test dollars.
   * `onStep` hears which of these is still under way: "create", "approve", "fund", then "record".
   */
  async open(owner, onStep = () => {}) {
    onStep("create");
    const { contractId } = await this.lanes.run("opener", () =>
      deployContract(
        this.server,
        this.keys.opener,
        this.code.treasury,
        treasuryArgs({ owner, cash: this.cash, share: this.share, desk: this.desk }),
      ),
    );
    onStep("approve");
    const at = Math.floor(Date.now() / 1000);
    await Promise.all([
      this.send("deskAdmin", call(this.desk, "approve", [arg.address(contractId)])).then(() => onStep("fund")),
      this.mint(contractId, TREASURY_CASH),
    ]);
    onStep("record");
    // Recorded last, so a treasury on the list is always ready to use.
    // An entry holds 64 bytes, so the time is written in base 36.
    await this.record(contractId, `${at.toString(36)} ${owner}`);
    const treasury = { id: contractId, owner, at };
    this.treasuries.set(contractId, treasury);
    return treasury;
  }

  /** Public facts the web app needs. */
  describe() {
    return {
      network: "testnet",
      rpcUrl: RPC_URL,
      passphrase: PASSPHRASE,
      desk: this.desk,
      cash: this.cash,
      share: this.share,
      cashCode: CASH_CODE,
      shareCode: SHARE_CODE,
      cashIssuer: this.id("cashIssuer"),
      shareIssuer: this.id("shareIssuer"),
      deskAdmin: this.id("deskAdmin"),
      payees: PAYEES.map((name) => ({ name, address: this.id(name) })),
    };
  }
}
