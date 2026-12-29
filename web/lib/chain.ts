import type { rpc } from "@stellar/stellar-sdk";
import { readClient, rpcServer, view } from "./clients.ts";
import {
  decodeCalendar,
  decodeEntry,
  decodeOrder,
  decodePayout,
  decodePlan,
  decodePolicy,
  type Raw,
} from "./decode.ts";
import { readDeployment, signableDeployment } from "./deployment.ts";
import { fixtureSnapshot } from "./fixture.ts";
import { hostedFund, hostedOwner } from "./hosted.ts";
import type { DeploymentConfig, HistoryEntry, Panel, TreasurySnapshot } from "./types.ts";

const LEDGERS_PER_PAGE = 10_000;
const EVENT_PAGES = 3;

async function panel<T>(load: () => Promise<T>): Promise<Panel<T>> {
  try {
    return { status: "ready", data: await load() };
  } catch (err) {
    console.error("[treasury]", err);
    return { status: "error", error: "The testnet RPC did not answer this read." };
  }
}

/**
 * Finds the transaction behind each entry by its ledger time. The RPC only keeps recent
 * events, so older entries use the times in the deployment file. A ledger with more than one
 * match stays without a hash.
 */
async function withHashes(
  server: rpc.Server,
  cfg: DeploymentConfig,
  entries: HistoryEntry[]
): Promise<HistoryEntry[]> {
  if (entries.length === 0) return entries;
  const byTime = new Map<number, Set<string>>();
  for (const { at, hash } of cfg.transactions) if (at) byTime.set(at, (byTime.get(at) ?? new Set()).add(hash));
  try {
    const { sequence } = await server.getLatestLedger();
    const pages = Array.from({ length: EVENT_PAGES }, (_, i) => sequence - LEDGERS_PER_PAGE * (i + 1) + 1);
    const results = await Promise.allSettled(
      pages.map((startLedger, i) =>
        server.getEvents({
          startLedger: Math.max(1, startLedger),
          endLedger: i === 0 ? undefined : startLedger + LEDGERS_PER_PAGE,
          filters: [{ type: "contract", contractIds: [cfg.treasury, cfg.desk] }],
          limit: 1000,
        } as rpc.Api.GetEventsRequest)
      )
    );
    for (const res of results) {
      if (res.status === "rejected") continue;
      for (const e of res.value.events) {
        const at = Math.floor(Date.parse(e.ledgerClosedAt) / 1000);
        byTime.set(at, (byTime.get(at) ?? new Set()).add(e.txHash));
      }
    }
  } catch (err) {
    console.error("[treasury] events", err);
  }
  return entries.map((entry) => {
    const hashes = byTime.get(entry.at);
    return hashes?.size === 1 ? { ...entry, txHash: [...hashes][0] } : entry;
  });
}

const SHARED_MS = 10_000;
const HOSTED_MS = 1_500;
const shared = new Map<string, { at: number; read: Promise<TreasurySnapshot> }>();

/** Shares one read between visitors for a few seconds, so traffic does not reach the RPC. */
function sharedRead(key: string, ms: number, read: () => Promise<TreasurySnapshot>): Promise<TreasurySnapshot> {
  const found = shared.get(key);
  if (found && Date.now() - found.at <= ms) return found.read;
  if (shared.size > 200) shared.clear();
  const entry = { at: Date.now(), read: read() };
  shared.set(key, entry);
  entry.read.catch(() => shared.delete(key));
  return entry.read;
}

/** Everything the dashboard shows. Sample data appears only when EKMAN_FIXTURE=1. */
export function getTreasurySnapshot(scenario?: string | null): Promise<TreasurySnapshot> {
  if (process.env.EKMAN_FIXTURE === "1") return Promise.resolve(fixtureSnapshot(scenario));
  if (signableDeployment() !== null) return readDeployed();
  return sharedRead("", SHARED_MS, readDeployed);
}

/** The same for a treasury that a visitor opened, or null when the hosted fund does not know it. */
export async function getHostedSnapshot(id: string): Promise<TreasurySnapshot | null> {
  const fund = await hostedFund();
  const owner = await hostedOwner(fund, id);
  if (!owner) return null;
  const cfg: DeploymentConfig = { ...fund, treasury: id, owner, deployedAt: "", transactions: [] };
  return sharedRead(id, HOSTED_MS, async () => ({ ...(await readSnapshot("testnet", cfg)), owner, payees: fund.payees }));
}

async function readDeployed(): Promise<TreasurySnapshot> {
  const found = readDeployment();
  if ("config" in found) return readSnapshot(found.source, found.config);
  const failed = { status: "error" as const, error: "error" in found ? found.error : "Nothing is deployed." };
  return {
    source: found.source,
    fetchedAt: Math.floor(Date.now() / 1000),
    actionsEnabled: false,
    treasury: null,
    cashCode: "USDC",
    shareCode: "shares",
    overview: failed,
    payouts: failed,
    openOrders: failed,
    history: failed,
  };
}

async function readSnapshot(source: "local" | "testnet", cfg: DeploymentConfig): Promise<TreasurySnapshot> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  const treasury = () => readClient(cfg, cfg.treasury);
  const desk = () => readClient(cfg, cfg.desk);
  const list = async (name: string) => view<Raw[]>(await treasury(), name);

  const [overview, payouts, openOrders, history] = await Promise.all([
    panel(async () => {
      const [t, d] = await Promise.all([treasury(), desk()]);
      const [plan, policy, paused, investing, calendar, nav] = await Promise.all([
        view<Raw>(t, "plan"),
        view<Raw>(t, "policy"),
        view<boolean>(t, "paused"),
        view<boolean>(t, "investing"),
        view<Raw>(d, "calendar"),
        view<bigint>(d, "nav"),
      ]);
      return {
        plan: decodePlan(plan),
        policy: decodePolicy(policy),
        paused,
        investing,
        calendar: decodeCalendar(calendar),
        nav: nav.toString(),
      };
    }),
    panel(async () => (await list("payouts")).map(decodePayout)),
    panel(async () => (await list("open_orders")).map(decodeOrder)),
    panel(async () => withHashes(rpcServer(cfg), cfg, (await list("history")).map(decodeEntry).reverse())),
  ]);

  return {
    source,
    fetchedAt,
    actionsEnabled: source === "local" && signableDeployment() !== null,
    treasury: cfg.treasury,
    cashCode: cfg.cashCode,
    shareCode: cfg.shareCode,
    overview,
    payouts,
    openOrders,
    history,
  };
}
