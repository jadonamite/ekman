import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AppFooter } from "@/components/site/app-footer";
import { ReloadButton } from "@/components/site/reload-button";
import { DashboardLoading } from "@/components/treasury/dashboard-loading";
import { MissingTreasury } from "@/components/treasury/missing-treasury";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getHostedSnapshot } from "@/lib/chain";
import { isTreasuryId, SERVICE_URL } from "@/lib/hosted";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Reads the treasury once for both of its pages, so moving between them does not load it again. */
export default async function OpenedTreasuryLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  if (!SERVICE_URL || !isTreasuryId(id)) notFound();
  return (
    <>
      <Suspense fallback={<DashboardLoading />}>
        <OpenedTreasury id={id} />
      </Suspense>
      {children}
    </>
  );
}

async function OpenedTreasury({ id }: { id: string }) {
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
        <TreasuryDashboard initial={snapshot} scenario={null} base={`/treasury/${id}`} />
      ) : !failed ? (
        <MissingTreasury id={id} />
      ) : (
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center gap-6 px-4 sm:px-6">
          <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
            This treasury could not be read
          </h1>
          <p className="max-w-prose text-ink-2">
            Stellar&apos;s testnet or our service did not respond. Your treasury remains on the network. Wait a minute and
            try again.
          </p>
          <ReloadButton>Try again</ReloadButton>
        </main>
      )}
      <AppFooter />
    </div>
  );
}
