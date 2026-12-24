import { NextResponse } from "next/server";
import { SERVICE_URL } from "./hosted";
import { testnetAnswers } from "./testnet";

/** Calls the hosted service for a visitor. Vercel's token proves the call comes from this site. */
export function callService(request: Request, path: string, init: RequestInit & { timeout: number }): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = request.headers.get("x-vercel-oidc-token");
  const visitor = request.headers.get("x-real-ip");
  if (token && visitor) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-Visitor", visitor);
  }
  return fetch(`${SERVICE_URL}${path}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(init.timeout) });
}

/** Passes a request on. `retry` in the answer means the service gave none, so asking again is safe. */
export async function relay(call: Promise<Response>) {
  try {
    const res = await call;
    const answer = await res.json();
    if (res.status < 500 || (res.status === 503 && !answer.retry)) return NextResponse.json(answer, { status: res.status });
    const why = (await testnetAnswers()) ? (res.status === 502 ? "rejected" : "service") : "testnet";
    return NextResponse.json({ ...answer, why }, { status: res.status });
  } catch (err) {
    console.error("[service]", err);
    return NextResponse.json({ error: "Our service on Render is not answering.", why: "service", retry: true }, { status: 503 });
  }
}
