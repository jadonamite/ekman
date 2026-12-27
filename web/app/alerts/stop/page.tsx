import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertLink } from "@/components/alerts/alert-link";
import { AppFooter } from "@/components/site/app-footer";

export const metadata: Metadata = { title: "Stop email alerts", robots: { index: false, follow: false } };

export default function StopAlertsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense>
        <AlertLink kind="stop" />
      </Suspense>
      <AppFooter />
    </div>
  );
}
