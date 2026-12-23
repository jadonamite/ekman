import type { Metadata } from "next";
import { AppFooter } from "@/components/site/app-footer";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getTreasurySnapshot } from "@/lib/chain";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Treasury",
  description:
    "Cash, fund shares, upcoming payouts and the next move of an Ekman treasury on Stellar testnet, with the next 14 fund days drawn ahead.",
  alternates: { canonical: "/treasury" },
};

export default async function TreasuryPage({ searchParams }: { searchParams: Promise<{ scenario?: string | string[] }> }) {
  const { scenario } = await searchParams;
  const picked = typeof scenario === "string" ? scenario : null;

  return (
    <div className="flex min-h-screen flex-col">
      <TreasuryDashboard initial={await getTreasurySnapshot(picked)} scenario={picked} />
      <AppFooter />
    </div>
  );
}
