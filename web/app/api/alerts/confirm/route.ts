import { forwardJson } from "@/lib/forward";

/** Turns alerts on from the button on the confirmation page. */
export function POST(request: Request) {
  return forwardJson(request, "/alerts/confirm");
}
