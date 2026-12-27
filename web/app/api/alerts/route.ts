import { NextResponse } from "next/server";
import { forwardJson } from "@/lib/forward";
import { isTreasuryId, SERVICE_URL } from "@/lib/hosted";
import { callService, relay } from "@/lib/service";

/** Whether a treasury has email alerts, with the address masked. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("treasury");
  if (!SERVICE_URL || !isTreasuryId(id)) return NextResponse.json({ ready: false, to: null });
  return relay(callService(request, `/alerts/${id}`, { timeout: 6_000 }));
}

/** Asks for alerts at an address, or stops them. The owner's signature is checked by the service. */
export function POST(request: Request) {
  return forwardJson(request, "/alerts");
}
