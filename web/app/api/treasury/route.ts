import { NextResponse } from "next/server";
import { getHostedSnapshot, getTreasurySnapshot } from "@/lib/chain";
import { isTreasuryId } from "@/lib/hosted";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const id = query.get("id");
  const headers = { "Cache-Control": "no-store" };
  if (id === null) return NextResponse.json(await getTreasurySnapshot(query.get("scenario")), { headers });
  if (!isTreasuryId(id)) return NextResponse.json({ error: "That is not a treasury address." }, { status: 400, headers });
  try {
    const snapshot = await getHostedSnapshot(id);
    if (snapshot) return NextResponse.json(snapshot, { headers });
    return NextResponse.json({ error: "No treasury here." }, { status: 404, headers });
  } catch (err) {
    console.error("[treasury]", err);
    return NextResponse.json({ error: "The testnet did not answer." }, { status: 502, headers });
  }
}
