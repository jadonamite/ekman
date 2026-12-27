import { NextResponse } from "next/server";
import { forwardJson } from "@/lib/forward";
import { isTreasuryId, SERVICE_URL } from "@/lib/hosted";
import { callService, relay } from "@/lib/service";

/** The payment name of a treasury, if it has one. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("treasury");
  if (!SERVICE_URL || !isTreasuryId(id)) return NextResponse.json({ name: null });
  return relay(callService(request, `/name-of/${id}`, { timeout: 6_000 }));
}

/** Gives a treasury a payment name. The owner's signature is checked by the service. */
export function POST(request: Request) {
  return forwardJson(request, "/names");
}
