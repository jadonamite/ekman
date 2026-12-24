import { Suspense, type ReactNode } from "react";
import { AppFooter } from "@/components/site/app-footer";
import { DashboardLoading } from "@/components/treasury/dashboard-loading";
import { TreasuryDashboard } from "@/components/treasury/treasury-dashboard";
import { getTreasurySnapshot } from "@/lib/chain";

export const dynamic = "force-dynamic";

/** Reads the example once for both of its pages. */
export default function ExampleLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<DashboardLoading />}>
        <Example />
      </Suspense>
      {children}
    </>
  );
}

async function Example() {
  return (
    <div className="flex min-h-screen flex-col">
      <TreasuryDashboard initial={await getTreasurySnapshot()} scenario={null} base="/example" />
      <AppFooter />
    </div>
  );
}
