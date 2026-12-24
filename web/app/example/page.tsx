import type { Metadata } from "next";
import { AppFooter } from "@/components/site/app-footer";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getTreasurySnapshot } from "@/lib/chain";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Example treasury",
  description: "An example of an Ekman treasury from a recorded test run: its cash, fund shares, payouts and history.",
  alternates: { canonical: "/example" },
};

export default async function ExamplePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <TreasuryDashboard initial={await getTreasurySnapshot()} scenario={null} />
      <AppFooter />
    </div>
  );
}
