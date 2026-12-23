import { runAction, trySweep } from "@/lib/actions";
import { readPayout } from "@/lib/payout-input";

export const POST = (request: Request) =>
  runAction(request, async (invoke, body, cfg) => {
    const hash = await invoke("add_payout", await readPayout(cfg, body));
    // A new payout may need a redemption that has to beat the next cut-off.
    const problem = await trySweep(invoke);
    return { message: problem ? `Payout added. The sweep did not run: ${problem}` : "Payout added.", hash };
  });
