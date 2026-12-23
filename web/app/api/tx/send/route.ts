import { Transaction } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { rpcServer } from "@/lib/clients";
import { hostedFund, SERVICE_URL } from "@/lib/hosted";

export const maxDuration = 60;

const WAIT_MS = 45_000;

/** Sends a transaction the owner has signed and waits for the network's answer. */
export async function POST(request: Request) {
  const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!SERVICE_URL) return refuse("This site has no hosted treasuries.", 404);
  let tx: Transaction;
  const fund = await hostedFund().catch(() => null);
  if (!fund) return refuse("The service is starting. Try again in a minute.", 503);
  try {
    const { xdr } = (await request.json()) as { xdr: string };
    if (typeof xdr !== "string" || xdr.length > 50_000) throw new Error();
    tx = new Transaction(xdr, fund.passphrase);
    if (tx.operations.length !== 1 || tx.operations[0].type !== "invokeHostFunction") throw new Error();
  } catch {
    return refuse("The signed transaction could not be read.", 400);
  }

  const server = rpcServer(fund);
  try {
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      console.error("[tx]", JSON.stringify(sent.errorResult ?? sent.status));
      return refuse("The testnet did not accept the transaction. Wait a few seconds and try again.", 422);
    }
    const giveUp = Date.now() + WAIT_MS;
    while (Date.now() < giveUp) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      const result = await server.getTransaction(sent.hash).catch(() => null);
      if (result?.status === "SUCCESS") return NextResponse.json({ hash: sent.hash });
      if (result?.status === "FAILED") return refuse("The transaction failed on the network. Refresh and try again.", 422);
    }
    return refuse("The network has not confirmed this yet. Refresh in a moment to see if it went through.", 504);
  } catch (err) {
    console.error("[tx]", err);
    return refuse("The testnet did not answer. Refresh to see if it went through before trying again.", 502);
  }
}
