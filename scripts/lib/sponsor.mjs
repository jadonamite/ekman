import { Address, Asset, Keypair, scValToNative, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { Limit } from "./lanes.mjs";
import { Refusal } from "./refusal.mjs";

const HOUR = 3_600_000;
/** The most a sponsored transaction may cost, in stroops: 3 XLM. */
export const MAX_FEE = 30_000_000n;
/** Below this the fee account is topped up, in stroops: 2,000 XLM. */
const LOW = 20_000_000_000n;

/**
 * The fee per operation a fee-bump offers for `inner`: the same inclusion fee the inner
 * transaction offered. The browser uses the same rule, so both build the same fee-bump.
 */
export function bumpBaseFee(inner) {
  const data = inner.toEnvelope().v1?.tx?.ext?.sorobanData;
  const resource = data ? BigInt(data.resourceFee) : 0n;
  const perOp = (BigInt(inner.fee) - resource) / BigInt(inner.operations.length);
  return (perOp < 100n ? 100n : perOp).toString();
}

/** Whether the account a transaction comes from has really signed it. */
export function signedBySource(inner) {
  const owner = Keypair.fromPublicKey(inner.source);
  const hash = inner.hash();
  return inner.signatures.some((s) => owner.verify(hash, typeof s.signature === "function" ? s.signature() : s.signature));
}

/** Why Ekman will not pay for `inner`, or null if it will. */
export function refuseToSponsor(inner, { ownerTreasury, cash, cashAsset }) {
  const [op, ...more] = inner.operations;
  if (!op || more.length > 0) return "Only single actions are paid for.";
  if (op.source && op.source !== inner.source) return "The action must come from the owner's account.";
  if (BigInt(inner.fee) > MAX_FEE) return "This action costs more than Ekman pays for.";
  const treasury = ownerTreasury(inner.source);
  if (!treasury) return "Only owners of treasuries opened here are paid for.";
  if (op.type === "changeTrust") {
    return op.line instanceof Asset && op.line.equals(cashAsset) ? null : "Only accepting the treasury's dollar is paid for.";
  }
  if (op.type !== "invokeHostFunction" || op.func?.type !== "hostFunctionTypeInvokeContract") {
    return "Only treasury actions are paid for.";
  }
  const invoke = op.func.invokeContract;
  const contract = Address.fromScAddress(invoke.contractAddress).toString();
  if (contract === treasury) return null;
  if (contract === cash && Buffer.from(invoke.functionName.bytes ?? invoke.functionName).toString() === "transfer") {
    const to = scValToNative(invoke.args[1]);
    if (to === treasury) return null;
  }
  return "Only actions on the owner's own treasury are paid for.";
}

/** Ekman's fee account: wraps owners' signed actions in fee-bumps so owners never need XLM. */
export class Sponsor {
  constructor({ fund, keypair, topUp, log = console.log }) {
    Object.assign(this, { fund, keypair, topUp, log });
    this.uses = new Limit(60, HOUR);
    this.checking = null;
  }

  get account() {
    return this.keypair.publicKey();
  }

  bump(xdrText) {
    const { fund } = this;
    let inner;
    try {
      inner = new Transaction(String(xdrText), fund.passphrase);
    } catch {
      throw new Refusal(400, "The signed transaction could not be read.");
    }
    const why = refuseToSponsor(inner, {
      ownerTreasury: (owner) => fund.treasuryOf(owner)?.id ?? null,
      cash: fund.cash,
      cashAsset: fund.cashAsset,
    });
    if (why) throw new Refusal(403, why);
    // Checked before counting, so nobody can use up another owner's allowance.
    if (!signedBySource(inner)) throw new Refusal(403, "The action is not signed by the owner.");
    if (!this.uses.take(inner.source)) throw new Refusal(429, "Too many actions from this owner in the last hour.");
    const bumped = TransactionBuilder.buildFeeBumpTransaction(this.keypair, bumpBaseFee(inner), inner, fund.passphrase);
    bumped.sign(this.keypair);
    this.#keepFunded();
    return { xdr: bumped.toXDR(), hash: Buffer.from(bumped.hash()).toString("hex") };
  }

  /** Tops the account up in the background when it runs low. */
  #keepFunded() {
    this.checking ??= this.topUp(this.account, LOW)
      .catch((err) => this.log(`fee account: ${err.message.slice(0, 200)}`))
      .finally(() => {
        this.checking = null;
      });
  }
}
