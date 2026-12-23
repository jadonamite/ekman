import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { SERVICE_URL } from "@/lib/hosted";
import { callService } from "@/lib/service";

export const maxDuration = 60;

const OPEN_MS = 50_000;
const STEP_MS = 6_000;

const isAccount = (owner: unknown): owner is string => typeof owner === "string" && StrKey.isValidEd25519PublicKey(owner);
const bad = () => NextResponse.json({ error: "The owner has to be a Stellar account address." }, { status: 400 });

/** Passes a request on. `retry` in the answer means the service gave none, so asking again is safe. */
async function relay(call: Promise<Response>) {
  try {
    const res = await call;
    return NextResponse.json(await res.json(), { status: res.status });
  } catch (err) {
    console.error("[open]", err);
    return NextResponse.json({ error: "Our service on Render is not answering.", retry: true }, { status: 503 });
  }
}

/** Opens a treasury for `owner`, or joins an opening that is already under way. */
export async function POST(request: Request) {
  if (!SERVICE_URL) return NextResponse.json({ error: "This site has no hosted treasuries." }, { status: 404 });
  const { owner } = ((await request.json().catch(() => null)) ?? {}) as { owner?: unknown };
  if (!isAccount(owner)) return bad();
  return relay(
    callService(request, "/treasuries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner }),
      timeout: OPEN_MS,
    }),
  );
}

/** How far the opening for `owner` has got. */
export async function GET(request: Request) {
  const owner = new URL(request.url).searchParams.get("owner");
  if (!SERVICE_URL || !isAccount(owner)) return bad();
  return relay(callService(request, `/openings/${owner}`, { timeout: STEP_MS }));
}
