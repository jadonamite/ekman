import { NextResponse } from "next/server";
import { SERVICE_URL } from "./hosted";
import { callService, relay } from "./service";

const MAX_BODY = 4_000;

/** Passes a small JSON request on to the service and returns its answer. */
export async function forwardJson(request: Request, path: string, timeout = 20_000) {
  if (!SERVICE_URL) return NextResponse.json({ error: "This site has no hosted treasuries." }, { status: 404 });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY) return NextResponse.json({ error: "The request is too large." }, { status: 413 });
  return relay(callService(request, path, { method: "POST", headers: { "Content-Type": "application/json" }, body: text, timeout }));
}
