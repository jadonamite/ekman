"use client";

import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/site/app-header";
import { PillButton, PillLink } from "@/components/kit/PillButton";
import { forgetOwner, useOwner } from "@/lib/owner";

/** Shown when the network has no such treasury. A visitor whose own is gone can open another. */
export function MissingTreasury({ id }: { id: string }) {
  const router = useRouter();
  const saved = useOwner();
  const own = saved?.treasury === id;
  return (
    <>
      <AppHeader address={saved?.address ?? null} base={!own && saved ? `/treasury/${saved.treasury}` : null} />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center gap-6 px-4 sm:px-6">
        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          There is no Ekman treasury at this address
        </h1>
        <p className="max-w-prose text-ink-2">
          {own ? "Stellar's testnet no longer has the treasury you opened. You can open a new one." : "Check the address or open a treasury of your own."}
        </p>
        {own ? (
          <PillButton
            onClick={() => {
              forgetOwner();
              router.push("/treasury");
            }}
          >
            Open a new treasury
          </PillButton>
        ) : (
          <PillLink href="/treasury">{saved ? "Go to your treasury" : "Open a treasury"}</PillLink>
        )}
      </main>
    </>
  );
}
