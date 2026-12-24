import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { SERVICE_URL } from "@/lib/hosted";
import { NETWORK } from "@/lib/network";
import { callService, relay } from "@/lib/service";

export const maxDuration = 60;

const SEND_MS = 50_000;
const LOOK_MS = 6_000;

const isAccount = (owner: unknown): owner is string => typeof owner === "string" && StrKey.isValidEd25519PublicKey(owner);
const none = () => NextResponse.json({ error: "There is no test USDC on this network." }, { status: 404 });
const bad = () => NextResponse.json({ error: "The owner has to be a Stellar account address." }, { status: 400 });

/** Sends test dollars to the wallet of a treasury's owner. */
export async function POST(request: Request) {
  if (!SERVICE_URL || NETWORK.testCash === null) return none();
  const { owner } = ((await request.json().catch(() => null)) ?? {}) as { owner?: unknown };
  if (!isAccount(owner)) return bad();
  return relay(
    callService(request, "/usdc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner }),
      timeout: SEND_MS,
    }),
  );
}

/** What became of the last request for `owner`. */
export async function GET(request: Request) {
  const owner = new URL(request.url).searchParams.get("owner");
  if (!SERVICE_URL || NETWORK.testCash === null) return none();
  if (!isAccount(owner)) return bad();
  return relay(callService(request, `/usdc/${owner}`, { timeout: LOOK_MS }));
}
