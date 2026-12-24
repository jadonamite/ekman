import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PillLink } from "@/components/kit/PillButton";
import { AppFooter } from "@/components/site/app-footer";
import { MissingTreasury } from "@/components/treasury/missing-treasury";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getHostedSnapshot } from "@/lib/chain";
import { isTreasuryId, SERVICE_URL } from "@/lib/hosted";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const metadata: Metadata = {
  title: "Your treasury",
  description: "A treasury opened by a visitor on Stellar testnet.",
  robots: { index: false, follow: false },
};

export default async function OpenedTreasuryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!SERVICE_URL || !isTreasuryId(id)) notFound();
  let snapshot: Awaited<ReturnType<typeof getHostedSnapshot>> = null;
  let failed = false;
  try {
    snapshot = await getHostedSnapshot(id);
  } catch (err) {
    console.error("[treasury]", err);
    failed = true;
  }

  return (
    <div className="flex min-h-screen flex-col">
      {snapshot ? (
        <TreasuryDashboard initial={snapshot} scenario={null} />
      ) : !failed ? (
        <MissingTreasury id={id} />
      ) : (
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center gap-6 px-4 sm:px-6">
          <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
            This treasury could not be read
          </h1>
          <p className="max-w-prose text-ink-2">
            Stellar&apos;s testnet or our service did not answer. The treasury itself is safe on the network. Wait a minute,
            then try again.
          </p>
          <PillLink href={`/treasury/${id}`} chip={false}>
            Try again
          </PillLink>
        </main>
      )}
      <AppFooter />
    </div>
  );
}
