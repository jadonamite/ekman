import { Asset, FeeBumpTransaction, rpc, Transaction } from "@stellar/stellar-sdk";
import { after, NextResponse } from "next/server";
import { rpcServer } from "@/lib/clients";
import type { Why } from "@/lib/failure";
import { hostedFund, isTreasuryId, SERVICE_URL } from "@/lib/hosted";
import { sendAndWait } from "@/lib/send";
import type { FundConfig } from "@/lib/types";
import { cashAsset } from "@/lib/wallet";

export const maxDuration = 120;

/** Only what this site prepares is sent: contract calls, and accepting the dollar. */
function ours(tx: Transaction, fund: FundConfig): boolean {
  const [op, ...more] = tx.operations;
  if (!op || more.length > 0) return false;
  if (op.type === "invokeHostFunction") return true;
  return op.type === "changeTrust" && op.line instanceof Asset && cashAsset(fund).equals(op.line);
}

/** Sends a transaction the owner has signed and waits for the network's answer. */
export async function POST(request: Request) {
  const refuse = (error: string, status: number, why?: Why) => NextResponse.json({ error, why }, { status });
  if (!SERVICE_URL) return refuse("This site has no hosted treasuries.", 404);
  let sponsored = false;
  let tx: Transaction | FeeBumpTransaction;
  let treasury: unknown;
  const fund = await hostedFund().catch(() => null);
  if (!fund) return refuse("Our service did not answer.", 503, "service");
  try {
    const body = (await request.json()) as { xdr: string; treasury?: unknown; sponsored?: unknown };
    const { xdr } = body;
    treasury = body.treasury;
    if (typeof xdr !== "string" || xdr.length > 50_000) throw new Error();
    tx = new Transaction(xdr, fund.passphrase);
    if (!ours(tx, fund)) throw new Error();
    sponsored = body.sponsored === true && Boolean(fund.sponsor);
  } catch {
    return refuse("The signed transaction could not be read.", 400);
  }
  if (sponsored) {
    // Ekman's fee account pays the network fee, so the owner needs no XLM.
    const res = await fetch(`${SERVICE_URL}/sponsor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ xdr: tx.toXDR() }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const answer = (await res?.json().catch(() => null)) as { xdr?: string; error?: string } | null;
    // A fee account that answered gives its own reason, so no general one replaces it.
    if (!res?.ok || !answer?.xdr) return refuse(answer?.error ?? "Our fee account did not answer.", res ? 422 : 503, res ? undefined : "service");
    tx = new FeeBumpTransaction(answer.xdr, fund.passphrase);
  }

  const server = rpcServer(fund);
  const hash = Buffer.from(tx.hash()).toString("hex");
  const expires = Number((tx instanceof FeeBumpTransaction ? tx.innerTransaction : tx).timeBounds?.maxTime ?? 0);
  switch (await sendAndWait(server, tx, { hash, expires })) {
    case "done":
      // The service looks at the treasury now instead of at its next round.
      if (isTreasuryId(treasury)) {
        after(() => fetch(`${SERVICE_URL}/wake/${treasury}`, { method: "POST", signal: AbortSignal.timeout(8_000) }).catch(() => {}));
      }
      return NextResponse.json({ hash });
    case "failed":
      // A failed transaction changed nothing, so the browser may prepare a new one.
      return NextResponse.json({ error: "The transaction failed on the network.", failed: true }, { status: 422 });
    case "refused":
      return refuse("The testnet did not accept the transaction.", 422, "rejected");
    case "expired":
      return refuse("The network did not take the transaction in time.", 422, "expired");
    default:
      return refuse("The network has not confirmed this yet.", 504);
  }
}

/** What became of a transaction that was sent: done, failed, expired without being taken, or not known yet. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const hash = query.get("hash") ?? "";
  const expires = Number(query.get("expires"));
  if (!SERVICE_URL || !/^[0-9a-f]{64}$/.test(hash)) return NextResponse.json({ error: "The request is missing something." }, { status: 400 });
  try {
    const result = await rpcServer(await hostedFund()).getTransaction(hash);
    const outcome =
      result.status === rpc.Api.GetTransactionStatus.SUCCESS
        ? "done"
        : result.status === rpc.Api.GetTransactionStatus.FAILED
          ? "failed"
          : expires > 0 && Number(result.latestLedgerCloseTime) > expires
            ? "expired"
            : "unknown";
    return NextResponse.json({ outcome }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[tx]", err);
    return NextResponse.json({ outcome: "unknown" }, { status: 503 });
  }
}
