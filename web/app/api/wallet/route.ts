import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { hostedFund, SERVICE_URL } from "@/lib/hosted";
import { walletCash } from "@/lib/wallet";

export const dynamic = "force-dynamic";

/** How many dollars an account holds. `cash` is null when it has not accepted them yet. */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const owner = new URL(request.url).searchParams.get("owner") ?? "";
  if (!SERVICE_URL || !StrKey.isValidEd25519PublicKey(owner)) {
    return NextResponse.json({ error: "The request is missing something." }, { status: 400, headers });
  }
  try {
    const cash = await walletCash(await hostedFund(), owner);
    return NextResponse.json({ cash: cash === null ? null : cash.toString() }, { headers });
  } catch (err) {
    console.error("[wallet]", err);
    return NextResponse.json({ error: "The wallet could not be read." }, { status: 502, headers });
  }
}
