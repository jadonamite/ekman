const RPC = "https://soroban-testnet.stellar.org";
const PROBE_MS = 4_000;

/** Whether Stellar's testnet is up, asked after something has gone wrong. */
export async function testnetAnswers(url = RPC): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_MS),
    });
    const answer = (await res.json()) as { result?: { status?: string } };
    return answer.result?.status === "healthy";
  } catch {
    return false;
  }
}
