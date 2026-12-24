import { runAction, trySweep } from "@/lib/actions";
import { readClient, view } from "@/lib/clients";
import { decodePayout, type Raw } from "@/lib/decode";
import { fail } from "@/lib/refusals";

export const POST = (request: Request) =>
  runAction(request, async (invoke, body, cfg) => {
    const id = body.id;
    const scheduled = (await view<Raw[]>(await readClient(cfg, cfg.treasury), "payouts")).map(decodePayout);
    const payout = scheduled.find((p) => p.id === id);
    if (!payout) fail("That payout is no longer scheduled. Reload the page to see the current list.");
    if (payout.due > Date.now() / 1000) fail("That payout is not due yet.");
    // Settles orders first, so cash that has landed can be spent.
    await trySweep(invoke);
    const hash = await invoke("pay", { id: BigInt(payout.id) });
    return { message: `Payout #${payout.id} paid.`, hash };
  });
