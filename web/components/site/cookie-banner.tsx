"use client";

import Link from "next/link";
import { PillButton } from "@/components/kit/PillButton";
import { useConsent } from "./consent";

export function CookieBanner() {
  const { choice, ready, decide } = useConsent();
  if (!ready || choice !== null) return null;

  return (
    <div
      role="region"
      aria-label="Cookie choices"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-edge bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:px-8 md:flex-row md:items-center md:justify-between">
        <p className="max-w-prose text-sm leading-relaxed text-ink-2">
          Ekman saves your cookie preference in this browser and, if you open one, your test treasury. The site does not set advertising or tracking cookies.{" "}
          <Link href="/cookies" className="text-ink underline underline-offset-4">
            Read the cookie policy
          </Link>
        </p>
        <div className="flex shrink-0 gap-3">
          <PillButton variant="ghost" chip={false} onClick={() => decide("essential-only")}>
            Essential only
          </PillButton>
          <PillButton chip={false} onClick={() => decide("accepted")}>
            Accept all
          </PillButton>
        </div>
      </div>
    </div>
  );
}
