import { NextResponse } from "next/server";
import { getTreasurySnapshot } from "@/lib/chain";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scenario = url.searchParams.get("scenario");
  const snapshot = await getTreasurySnapshot(scenario);
  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
