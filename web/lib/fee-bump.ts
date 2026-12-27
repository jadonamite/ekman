import { TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";

/**
 * The fee-bump Ekman's fee account wraps around a signed action. The service builds the same one
 * from the same inputs, so the browser knows its hash before it is sent.
 */
export function feeBump(inner: Transaction, sponsor: string, passphrase: string) {
  const env = inner.toEnvelope();
  const ext = env.type === "envelopeTypeTx" ? env.v1.tx.ext : null;
  const resource = ext && "sorobanData" in ext ? ext.sorobanData.resourceFee : 0;
  const perOp = (BigInt(inner.fee) - BigInt(resource)) / BigInt(inner.operations.length);
  const baseFee = (perOp < 100n ? 100n : perOp).toString();
  return TransactionBuilder.buildFeeBumpTransaction(sponsor, baseFee, inner, passphrase);
}
