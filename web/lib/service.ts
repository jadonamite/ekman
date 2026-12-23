import { SERVICE_URL } from "./hosted";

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
