"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PillButton, PillLink } from "@/components/kit/PillButton";
import { canOpen, openTreasury, useOwner } from "@/lib/owner";

const STEPS = ["Creating your treasury on Stellar", "The fund is approving it", "Adding 250,000 test dollars", "Nearly there"];
const STEP_MS = 7_000;

/** Offers a visitor their own treasury, or the way back to the one they opened. */
export function OpenTreasury() {
  const router = useRouter();
  const owner = useOwner();
  const [busy, setBusy] = useState<"guest" | "wallet" | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!busy) return;
    setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), STEP_MS);
    return () => clearInterval(timer);
  }, [busy]);

  if (!canOpen) return null;

  async function open(kind: "guest" | "wallet") {
    setBusy(kind);
    setError(null);
    try {
      router.push(`/treasury/${(await openTreasury(kind)).treasury}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <section className="dot-card flex flex-wrap items-center justify-between gap-6 p-4 sm:p-6">
      <div className="max-w-xl">
        <h2 className="text-xl font-semibold tracking-tight">{owner ? "Your treasury is running" : "Open your own treasury"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          {owner
            ? "Add payouts, move cash and watch them get paid, even with this page closed."
            : "Get 250,000 test dollars in a treasury only you control. Schedule payouts and Ekman pays them on time. It is free, takes under a minute and needs no wallet."}
        </p>
        <p role="status" className="mt-2 text-sm text-ink empty:hidden">
          {busy ? `${STEPS[step]}...` : ""}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-ink">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {owner ? (
          <PillLink href={`/treasury/${owner.treasury}`}>Go to your treasury</PillLink>
        ) : (
          <>
            <PillButton onClick={() => open("guest")} disabled={busy !== null}>
              {busy === "guest" ? "Opening" : "Open a treasury"}
            </PillButton>
            <PillButton variant="ghost" chip={false} onClick={() => open("wallet")} disabled={busy !== null}>
              {busy === "wallet" ? "Opening" : "Use Varial wallet"}
            </PillButton>
          </>
        )}
      </div>
    </section>
  );
}
