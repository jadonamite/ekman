import type { FeeBumpTransaction, rpc, Transaction } from "@stellar/stellar-sdk";

export type Outcome = "done" | "failed" | "refused" | "expired" | "unconfirmed";

type Server = Pick<rpc.Server, "sendTransaction" | "getTransaction">;

/**
 * Sends a signed transaction and waits for the network's answer. "refused" is only returned
 * when the network certainly did not take it, because the browser may then try again.
 */
export async function sendAndWait(
  server: Server,
  tx: Transaction | FeeBumpTransaction,
  { hash, expires, waitMs = 105_000, resendMs = 6_000, pauseMs = 1_000 }: { hash: string; expires: number; waitMs?: number; resendMs?: number; pauseMs?: number },
): Promise<Outcome> {
  const giveUp = Date.now() + waitMs;
  let nextSend = 0;
  /** A send got no answer, so the network may already have the transaction. */
  let unsure = false;
  while (Date.now() < giveUp) {
    try {
      // Sent again now and then, because a busy network can drop a transaction it has accepted.
      if (Date.now() >= nextSend) {
        const sent = await server.sendTransaction(tx).catch((err) => {
          unsure = true;
          throw err;
        });
        // After a lost answer, an error can mean the first copy already went through.
        if (sent.status === "ERROR" && nextSend === 0 && !unsure) {
          console.error("[tx]", hash, JSON.stringify(sent.errorResult ?? sent.status));
          return "refused";
        }
        nextSend = Date.now() + resendMs;
      }
      const result = await server.getTransaction(hash);
      if (result.status === "SUCCESS") return "done";
      if (result.status === "FAILED") {
        console.error("[tx]", hash, JSON.stringify(result.resultXdr));
        return "failed";
      }
      if (expires && Number(result.latestLedgerCloseTime) > expires) return "expired";
    } catch (err) {
      console.error("[tx]", hash, err);
    }
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return "unconfirmed";
}
