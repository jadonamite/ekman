import crypto from "node:crypto";
import {
  Address,
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Keypair,
  Operation,
  StrKey,
  xdr,
} from "@stellar/stellar-sdk";
import { CALENDAR, CASH, HORIZON_URL, PASSPHRASE, RPC_URL, UNIT } from "./config.mjs";
import {
  SHARE_CODE,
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
  hasContract,
  read,
  submit,
  withRetry,
} from "./tx.mjs";

const FUND_CASH = 100_000_000n * UNIT;
const PAYEES = ["payroll", "supplier", "contractor"];
const KEEPERS = 4;
export const KEEPER_ROLES = Array.from({ length: KEEPERS }, (_, i) => `keeper${i}`);
const ROLES = ["registry", "deskAdmin", "opener", "cashIssuer", "shareIssuer", "sponsor", ...PAYEES, ...KEEPER_ROLES];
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
      Keypair.fromRawEd25519Seed(crypto.createHmac("sha256", seed).update(`ekman:v2:${role}`).digest()),
    ]),
  );
}

const saltFor = (owner) => crypto.createHash("sha256").update(`ekman:treasury:${owner}`).digest();

/** The address a contract gets when `deployer` creates it with `salt`. */
export function contractIdFor(deployer, salt) {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: crypto.createHash("sha256").update(PASSPHRASE).digest(),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(deployer).toScAddress(), salt }),
      ),
    }),
  );
  return StrKey.encodeContract(crypto.createHash("sha256").update(preimage.toXdr()).digest());
}

/** Waits for every job to end, then throws the first failure. */
async function allDone(jobs) {
  const failed = (await Promise.allSettled(jobs)).find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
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

  /** Whether the dollar is a test one that this fund can print. */
  get printsCash() {
    return CASH.issuer === null;
  }

  get cashIssuer() {
    return CASH.issuer ?? this.id("cashIssuer");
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

  /** The dollars in an account, or null when it has not accepted them. */
  async cashOf(account) {
    const key = xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: Keypair.fromPublicKey(account).xdrAccountId(),
        asset: new Asset(CASH.code, this.cashIssuer).toTrustLineXdrObject(),
      }),
    );
    const { entries } = await withRetry(() => this.server.getLedgerEntries(key));
    return entries.length > 0 ? BigInt(entries[0].val.value.balance) : null;
  }

  /** Finds the fund this seed owns, or creates it. A start that was cut short is continued. */
  async start() {
    const cashAsset = new Asset(CASH.code, this.cashIssuer);
    this.cashAsset = cashAsset;
    this.passphrase = PASSPHRASE;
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
    /** Every data entry, for the names and alerts kept beside the treasuries. */
    this.entries = registry ?? new Map();
    // The fee account came after the first funds, so it is created here when missing.
    await this.ensureSponsor();
    this.log(`Fund desk ${this.desk}, ${this.treasuries.size} treasuries`);
  }

  /** Creates the fee account. Until it exists, owners are not told about it. */
  async ensureSponsor() {
    try {
      await fundWithFriendbot(this.id("sponsor"));
      this.sponsorReady = true;
    } catch (err) {
      this.log(`Fee account not created yet: ${err.message}`);
    }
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
    if (this.printsCash) await this.mint(desk, FUND_CASH);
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

  /** Every owner has one treasury address here, known before anything is deployed. */
  addressFor(owner) {
    return contractIdFor(this.id("opener"), saltFor(owner));
  }

  has(contractId) {
    return hasContract(this.server, contractId);
  }

  deploy(owner) {
    const args = treasuryArgs({ owner, cash: this.cash, share: this.share, desk: this.desk });
    return this.lanes.run("opener", () =>
      deployContract(this.server, this.keys.opener, this.code.treasury, args, saltFor(owner)),
    );
  }

  /**
   * Deploys a treasury that `owner` controls and approves it at the fund. It opens empty.
   * An opening that was cut short is continued: the address never changes, so there is no second one.
   * `onStep` hears which step is under way: "create", "approve", then "record".
   */
  async open(owner, onStep = () => {}, prepare = async () => {}) {
    const id = this.addressFor(owner);
    onStep("create");
    // Everything is waited for, so a failure never leaves work running behind it.
    await allDone([this.ensureDeployed(id, owner), prepare()]);
    onStep("approve");
    await this.send("deskAdmin", call(this.desk, "approve", [arg.address(id)]));
    onStep("record");
    // Recorded last, so a treasury on the list is always ready to use.
    // An entry holds 64 bytes, so the time is written in base 36.
    const at = Math.floor(Date.now() / 1000);
    await this.record(id, `${at.toString(36)} ${owner}`);
    const treasury = { id, owner, at };
    this.treasuries.set(id, treasury);
    return treasury;
  }

  async ensureDeployed(id, owner) {
    if (await this.has(id)) return;
    try {
      await this.deploy(owner);
    } catch (err) {
      // The answer can get lost after the network has done the work.
      if (!(await this.has(id))) throw err;
    }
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
      cashCode: CASH.code,
      shareCode: SHARE_CODE,
      cashIssuer: this.cashIssuer,
      shareIssuer: this.id("shareIssuer"),
      deskAdmin: this.id("deskAdmin"),
      sponsor: this.sponsorReady ? this.id("sponsor") : null,
      payees: PAYEES.map((name) => ({ name, address: this.id(name) })),
    };
  }
}
