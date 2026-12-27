import { NETWORK } from "@/lib/network";

/** Points Stellar wallets at the federation server for payment names (SEP-1, SEP-2). */
export function GET() {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://ekman.namite.xyz").replace(/\/$/, "");
  const body = `NETWORK_PASSPHRASE="${NETWORK.passphrase}"\nFEDERATION_SERVER="${site}/api/federation"\n`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}
