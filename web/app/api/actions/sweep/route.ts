import { runAction } from "@/lib/actions";

export const POST = (request: Request) =>
  runAction(request, async (invoke) => ({ message: "Sweep complete.", hash: await invoke("sweep") }));
