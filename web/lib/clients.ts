import { contract, rpc } from "@stellar/stellar-sdk";
import type { DeploymentConfig } from "./types.ts";

const cache = new Map<string, Promise<contract.Client>>();

export function rpcServer(cfg: DeploymentConfig): rpc.Server {
  return new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.rpcUrl.startsWith("http://"), timeout: 12_000 });
}

/** A read client for one contract. Its interface is fetched once per server process. */
export function readClient(cfg: DeploymentConfig, contractId: string): Promise<contract.Client> {
  const key = `${cfg.rpcUrl}|${contractId}`;
  let client = cache.get(key);
  if (!client) {
    client = contract.Client.from({
      contractId,
      networkPassphrase: cfg.passphrase,
      rpcUrl: cfg.rpcUrl,
      allowHttp: cfg.rpcUrl.startsWith("http://"),
    });
    client.catch(() => cache.delete(key));
    cache.set(key, client);
  }
  return client;
}

export async function view<T>(client: contract.Client, name: string): Promise<T> {
  const tx = await contract.Client.invoke(client, name, null);
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) throw new Error(`${name}: ${tx.simulation.error}`);
  return tx.result as T;
}
