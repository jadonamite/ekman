import { contract, rpc, StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { readClient } from "@/lib/clients";
import { withHeadroom } from "@/lib/headroom";
import { hostedFund, hostedOwner, isTreasuryId, SERVICE_URL } from "@/lib/hosted";
import { readAmount, readPayout, readRecipient } from "@/lib/payout-input";
import { ActionError, explain, fail, refusal } from "@/lib/refusals";
import { testnetAnswers } from "@/lib/testnet";
import type { Why } from "@/lib/failure";
import type { FundConfig } from "@/lib/types";

export const maxDuration = 30;

/** Stroops offered for a place in the next ledger. The minimum is often passed over. */
const FEE = "100000";
/** Long enough to approve in a wallet. After this the network can no longer accept it. */
const VALID_SECS = 90;

type Body = Record<string, unknown>;

const payoutId = (body: Body) => {
  if (typeof body.id !== "string" || !/^\d{1,19}$/.test(body.id)) fail("Pick a payout from the list.");
  return { id: BigInt(body.id as string) };
};

const ACTIONS: Record<string, { method: string; args: (fund: FundConfig, body: Body) => object | null | Promise<object> }> = {
  "add-payout": { method: "add_payout", args: readPayout },
  cancel: { method: "cancel_payout", args: (_, body) => payoutId(body) },
  pay: { method: "pay", args: (_, body) => payoutId(body) },
  sweep: { method: "sweep", args: () => null },
  withdraw: {
    method: "withdraw",
    args: async (fund, body) => ({ amount: readAmount(body.amount), to: await readRecipient(fund, body.to) }),
  },
};

/** Prepares a transaction for the owner's browser or wallet to sign. Nothing is sent here. */
export async function POST(request: Request) {
  const refuse = (error: string, status: number, why?: Why) => NextResponse.json({ error, why }, { status });
  if (!SERVICE_URL) return refuse("This site has no hosted treasuries.", 404);
  let body: Body;
  try {
    body = (await request.json()) as Body;
    if (typeof body !== "object" || body === null) throw new Error();
  } catch {
    return refuse("The request was not valid JSON.", 400);
  }
  const { treasury, source } = body;
  const action = Object.hasOwn(ACTIONS, String(body.action)) ? ACTIONS[String(body.action)] : null;
  if (!action || !isTreasuryId(treasury) || typeof source !== "string" || !StrKey.isValidEd25519PublicKey(source)) {
    return refuse("The request is missing something.", 400);
  }
  const fund = await hostedFund().catch(() => null);
  if (!fund) return refuse("Our service did not answer.", 503, "service");
  try {
    if ((await hostedOwner(fund, treasury)) !== source) return refuse("Only the owner of this treasury can do that.", 403);
    const args = (await action.args(fund, body)) as Record<string, unknown> | null;
    const base = await readClient(fund, treasury);
    const client = new contract.Client(base.spec, { ...base.options, publicKey: source });
    const tx = await contract.Client.invoke(client, action.method, args, { fee: FEE, timeoutInSeconds: VALID_SECS });
    if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) throw refusal(action.method, tx.simulation.error);
    if (!tx.built) throw new Error("The transaction was not built");
    return NextResponse.json({ xdr: withHeadroom(tx.built).toXdr(), passphrase: fund.passphrase });
  } catch (err) {
    if (err instanceof ActionError) return refuse(err.message, 422);
    return refuse(explain(err), 422, (await testnetAnswers()) ? "rejected" : "testnet");
  }
}
