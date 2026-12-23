"use client";

import { PillButton } from "@/components/kit/PillButton";
import { useConsent } from "./consent";

export function FooterConsent() {
  const { choice, ready, decide } = useConsent();
  if (!ready) return <div className="min-h-[88px]" />;

  const status =
    choice === null ? "No cookie choice saved yet." : choice === "accepted" ? "All cookies accepted." : "Essential storage only.";

  return (
    <div className="space-y-3 md:text-right">
      <p className="text-sm text-ink-2">{status}</p>
      <div className="flex flex-wrap gap-3 md:justify-end">
        {choice !== "essential-only" && (
          <PillButton variant="ghost" chip={false} onClick={() => decide("essential-only")}>
            Essential only
          </PillButton>
        )}
        {choice !== "accepted" && (
          <PillButton variant="ghost" chip={false} onClick={() => decide("accepted")}>
            Accept all
          </PillButton>
        )}
      </div>
    </div>
  );
}
