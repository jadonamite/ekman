import { NextResponse } from "next/server";
import { SERVICE_URL } from "@/lib/hosted";
import { callService, relay } from "@/lib/service";

/**
 * Stops alerts. Mail apps send their one-click unsubscribe here with the token in the address;
 * the stop page sends it in the body.
 */
export async function POST(request: Request) {
  if (!SERVICE_URL) return NextResponse.json({ error: "This site has no hosted treasuries." }, { status: 404 });
  const fromUrl = new URL(request.url).searchParams.get("t");
  const fromBody = fromUrl ? null : ((await request.json().catch(() => null)) as { t?: unknown } | null)?.t;
  const t = fromUrl ?? (typeof fromBody === "string" ? fromBody : "");
  if (!t || t.length > 1_000) return NextResponse.json({ error: "This link is not valid." }, { status: 400 });
  return relay(
    callService(request, "/alerts/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t }),
      timeout: 20_000,
    }),
  );
}
