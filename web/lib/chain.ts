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
let shared: { at: number; read: Promise<TreasurySnapshot> } | null = null;

/**
 * Everything the dashboard shows. Sample data appears only when EKMAN_FIXTURE=1. A view-only
 * site shares one read between visitors for a few seconds, so traffic does not reach the RPC.
 */
export function getTreasurySnapshot(scenario?: string | null): Promise<TreasurySnapshot> {
  if (process.env.EKMAN_FIXTURE === "1") return Promise.resolve(fixtureSnapshot(scenario));
  if (signableDeployment() !== null) return readSnapshot();
  if (!shared || Date.now() - shared.at > SHARED_MS) shared = { at: Date.now(), read: readSnapshot() };
  return shared.read;
}

async function readSnapshot(): Promise<TreasurySnapshot> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  const found = readDeployment();
  if (!("config" in found)) {
    const failed = { status: "error" as const, error: "error" in found ? found.error : "Nothing is deployed." };
    return {
      source: found.source,
      fetchedAt,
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

  const cfg = found.config;
  const treasury = () => readClient(cfg, cfg.treasury);
  const desk = () => readClient(cfg, cfg.desk);
  const list = async (name: string) => view<Raw[]>(await treasury(), name);

  const [overview, payouts, openOrders, history] = await Promise.all([
    panel(async () => {
      const [t, d] = await Promise.all([treasury(), desk()]);
      const [plan, policy, paused, calendar, nav] = await Promise.all([
        view<Raw>(t, "plan"),
        view<Raw>(t, "policy"),
        view<boolean>(t, "paused"),
        view<Raw>(d, "calendar"),
        view<bigint>(d, "nav"),
      ]);
      return {
        plan: decodePlan(plan),
        policy: decodePolicy(policy),
        paused,
        calendar: decodeCalendar(calendar),
        nav: nav.toString(),
      };
    }),
    panel(async () => (await list("payouts")).map(decodePayout)),
    panel(async () => (await list("open_orders")).map(decodeOrder)),
    panel(async () => withHashes(rpcServer(cfg), cfg, (await list("history")).map(decodeEntry).reverse())),
  ]);

  return {
    source: found.source,
    fetchedAt,
    actionsEnabled: signableDeployment() !== null,
    treasury: cfg.treasury,
    cashCode: cfg.cashCode,
    shareCode: cfg.shareCode,
    overview,
    payouts,
    openOrders,
    history,
  };
}
