import type { ReactNode } from "react";
import { formatUnits, timeFrom } from "@/lib/format";
import type { Overview, TreasurySnapshot } from "@/lib/types";

/** Warnings about the treasury: frozen shares, a short payout, a pause. */
export function States({ overview, snap, zone }: { overview: Overview; snap: TreasurySnapshot; zone: string }) {
  const { plan, paused } = overview;
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const short = payouts.find((p) => p.id === plan.shortPayout);
  const heldBefore =
    BigInt(plan.shares) > 0n ||
    (snap.history.status === "ready" && snap.history.data.some((e) => e.kind === "SharesReceived"));

  return (
    <>
      {plan.frozen && (
        <State critical title={heldBefore ? "Fund shares are frozen" : "Waiting for the fund's approval"}>
          {heldBefore
            ? "The fund has blocked this treasury from using its shares. They cannot cover payouts while the freeze remains in place. Upcoming payouts must be covered with available cash."
            : "The fund has not approved this treasury to hold its shares yet. Cash will remain in the treasury until approval is granted."}
        </State>
      )}
      {plan.shortPayout !== null && (
        <State critical title={`Payout #${plan.shortPayout} is short by ${formatUnits(plan.shortAmount)}`}>
          {short ? `It is due ${timeFrom(short.due, snap.fetchedAt, zone)}. ` : ""}
          Add cash to the treasury to cover the difference.
        </State>
      )}
      {!overview.investing && (
        <State title="Investing is off">Cash coming out of the fund stays in the treasury until you resume investing.</State>
      )}
      {paused && <State title="The treasury is paused">No sweeps or payouts will be processed until the owner resumes it.</State>}
    </>
  );
}

function State({ critical = false, title, children }: { critical?: boolean; title: string; children: ReactNode }) {
  return (
    <div
      role={critical ? "alert" : "status"}
      className={`flex gap-3 rounded-xl border p-4 sm:px-6 ${critical ? "border-critical bg-[color-mix(in_srgb,var(--critical)_14%,var(--plane))]" : "border-ink-3 bg-surface"}`}
    >
      <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${critical ? "bg-critical" : "bg-ink"}`} />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-2">{children}</p>
      </div>
    </div>
  );
}
