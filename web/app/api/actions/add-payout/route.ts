import { contract, StrKey } from "@stellar/stellar-sdk";
import { fail, runAction, trySweep } from "@/lib/actions";
import { readClient } from "@/lib/clients";
import { parseUnits } from "@/lib/format";
import type { DeploymentConfig } from "@/lib/types";

/** Whether the payee has a trustline for the test dollar. */
async function canReceive(cfg: DeploymentConfig, payee: string): Promise<boolean> {
  try {
    const cash = await readClient(cfg, cfg.cash);
    const tx = await contract.Client.invoke(cash, "authorized", { id: payee });
    return tx.result === true;
  } catch {
    return false;
  }
}

export const POST = (request: Request) =>
  runAction(request, async (invoke, body, cfg) => {
    const payee = typeof body.payee === "string" ? body.payee.trim() : "";
    const minutes = Number(body.minutes);
    if (!StrKey.isValidEd25519PublicKey(payee) && !StrKey.isValidContract(payee)) {
      fail("Enter a Stellar address that starts with G or C.");
    }
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 525_600) {
      fail("Enter how many minutes from now the payout is due.");
    }
    let amount = 0n;
    try {
      amount = parseUnits(String(body.amount ?? ""));
    } catch (err) {
      fail((err as Error).message);
    }
    if (!(await canReceive(cfg, payee))) {
      fail(`That address cannot receive ${cfg.cashCode} yet. It needs a trustline for the test dollar.`);
    }

    const due = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
    const hash = await invoke("add_payout", { payee, amount, due });
    // A new payout may need a redemption that has to beat the next cut-off.
    const problem = await trySweep(invoke);
    return { message: problem ? `Payout added. The sweep did not run: ${problem}` : "Payout added.", hash };
  });
