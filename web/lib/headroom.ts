import { SorobanDataBuilder, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";

/** Extra bytes a call may write: room for history entries and orders added after it was prepared. */
const WRITE_BYTES = 1_024;
const READ_BYTES = 1_024;

/**
 * Raises the limits of a prepared transaction. A sweep can change the treasury between preparing
 * and sending, and the network rejects a call that outgrows its limits. Part of the larger fee
 * pays for the higher limits; whatever is unused is refunded.
 */
export function withHeadroom(tx: Transaction): Transaction {
  const envelope = tx.toEnvelope();
  if (envelope.type !== "envelopeTypeTx" || envelope.value.tx.ext.type !== "sorobanData") return tx;
  const data = envelope.value.tx.ext.value;
  const { instructions, diskReadBytes, writeBytes } = data.resources;
  const sorobanData = new SorobanDataBuilder(data)
    .setResources(Math.ceil(instructions * 1.5), diskReadBytes + READ_BYTES, writeBytes + WRITE_BYTES)
    .setResourceFee((data.resourceFee * 2n + 100_000n).toString())
    .build();
  return TransactionBuilder.cloneFrom(tx, { sorobanData }).build();
}
