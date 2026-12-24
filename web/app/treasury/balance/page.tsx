import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppFooter } from "@/components/site/app-footer";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getTreasurySnapshot } from "@/lib/chain";
import { SERVICE_URL } from "@/lib/hosted";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Treasury", robots: { index: false, follow: false } };

/** The balance of the deployment on this machine. Hosted treasuries have a page each. */
export default async function LocalBalancePage() {
  if (SERVICE_URL) redirect("/treasury");
  return (
    <div className="flex min-h-screen flex-col">
      <TreasuryDashboard initial={await getTreasurySnapshot()} scenario={null} base="/treasury" />
      <AppFooter />
    </div>
  );
}
