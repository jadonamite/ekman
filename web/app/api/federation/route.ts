import { NextResponse } from "next/server";
import { SERVICE_URL } from "@/lib/hosted";
import { NAME_DOMAIN } from "@/lib/names";
import { callService } from "@/lib/service";

const CORS = { "Access-Control-Allow-Origin": "*" };
const notFound = () => NextResponse.json({ detail: "not found" }, { status: 404, headers: CORS });

/**
 * Stellar federation (SEP-2). `?q=acme*ekman.namite.xyz&type=name` gives the treasury's address;
 * `?q=C...&type=id` gives its name back.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q") ?? "";
  const type = params.get("type");
  if (!SERVICE_URL) return notFound();
  if (type === "name") {
    const [name, domain] = q.toLowerCase().split("*");
    if (!name || domain !== NAME_DOMAIN) return notFound();
    const res = await callService(request, `/names/${encodeURIComponent(name)}`, { timeout: 6_000 }).catch(() => null);
    const found = res?.ok ? ((await res.json()) as { treasury?: string }) : null;
    return found?.treasury ? NextResponse.json({ stellar_address: `${name}*${NAME_DOMAIN}`, account_id: found.treasury }, { headers: CORS }) : notFound();
  }
  if (type === "id") {
    const res = await callService(request, `/name-of/${encodeURIComponent(q)}`, { timeout: 6_000 }).catch(() => null);
    const found = res?.ok ? ((await res.json()) as { name?: string | null }) : null;
    return found?.name ? NextResponse.json({ stellar_address: `${found.name}*${NAME_DOMAIN}`, account_id: q }, { headers: CORS }) : notFound();
  }
  return NextResponse.json({ detail: "not implemented" }, { status: 501, headers: CORS });
}
