import { contract, rpc } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { readClient } from "./clients.ts";
import { demoKeypair, signableDeployment } from "./deployment.ts";
import { explain, refusal } from "./refusals.ts";
import type { DeploymentConfig } from "./types.ts";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Accepts only a page served from localhost, on a development server with a local deployment. */
function check(request: Request): DeploymentConfig | NextResponse {
  const cfg = signableDeployment();
  if (!cfg) return refuse("Actions only run in development with a local deployment.", 403);
  const host = request.headers.get("host") ?? "";
  if (!/^localhost(:\d+)?$/.test(host) || request.headers.get("origin") !== `http://${host}`) {
    return refuse("Actions only run from localhost.", 403);
  }
  return cfg;
}

export type Invoke = (method: string, args?: Record<string, unknown>) => Promise<string>;

export interface ActionResult {
  message: string;
  hash: string;
}

/* Requests share one account, so they are sent one at a time. */
let queue: Promise<unknown> = Promise.resolve();

export async function runAction(
  request: Request,
  action: (invoke: Invoke, body: Record<string, unknown>, cfg: DeploymentConfig) => Promise<ActionResult>
): Promise<NextResponse> {
  const cfg = check(request);
  if (cfg instanceof NextResponse) return cfg;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
    if (typeof body !== "object" || body === null) throw new Error();
  } catch {
    return refuse("The request was not valid JSON.", 400);
  }

  const invoke: Invoke = async (method, args) => {
    const keypair = demoKeypair(cfg.owner);
    const signer = contract.basicNodeSigner(keypair, cfg.passphrase);
    const base = await readClient(cfg, cfg.treasury);
    const client = new contract.Client(base.spec, {
      ...base.options,
      publicKey: keypair.publicKey(),
      ...signer,
    });
    const tx = await contract.Client.invoke(client, method, args ?? null);
    if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) throw refusal(method, tx.simulation.error);
    const sent = await tx.signAndSend({ force: true });
    if (sent.getTransactionResponse?.status !== "SUCCESS") {
      throw new Error(`${method} ended as ${sent.getTransactionResponse?.status ?? "unknown"}.`);
    }
    return sent.sendTransactionResponse?.hash ?? "";
  };

  const run = queue.then(() => action(invoke, body, cfg));
  queue = run.catch(() => undefined);
  try {
    return NextResponse.json(await run);
  } catch (err) {
    return refuse(explain(err), 422);
  }
}

/** Runs a sweep that accompanies another action, and reports why if it could not run. */
export async function trySweep(invoke: Invoke): Promise<string | null> {
  try {
    await invoke("sweep");
    return null;
  } catch (err) {
    return explain(err);
  }
}
