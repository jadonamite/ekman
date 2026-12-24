import type { Metadata } from "next";
import { AppFooter } from "@/components/site/app-footer";
import { StartScreen } from "@/components/treasury/start-screen";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getTreasurySnapshot } from "@/lib/chain";
import { SERVICE_URL } from "@/lib/hosted";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open a treasury",
  description:
    "Connect Varial and open an Ekman treasury on Stellar testnet. It manages the cash needed for upcoming payouts and moves the excess into a tokenized money-market fund.",
  alternates: { canonical: "/treasury" },
};

/** Where a visitor opens a treasury. Without the hosted service it shows the deployment on this machine. */
export default async function TreasuryPage({ searchParams }: { searchParams: Promise<{ scenario?: string | string[] }> }) {
  if (SERVICE_URL) {
    return (
      <div className="flex min-h-screen flex-col">
        <StartScreen />
        <AppFooter />
      </div>
    );
  }
  const { scenario } = await searchParams;
  const picked = typeof scenario === "string" ? scenario : null;
  return (
    <div className="flex min-h-screen flex-col">
      <TreasuryDashboard initial={await getTreasurySnapshot(picked)} scenario={picked} base="/treasury" />
      <AppFooter />
    </div>
  );
}
