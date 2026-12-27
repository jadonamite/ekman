import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertLink } from "@/components/alerts/alert-link";
import { AppFooter } from "@/components/site/app-footer";

export const metadata: Metadata = { title: "Confirm email alerts", robots: { index: false, follow: false } };

export default function ConfirmAlertsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense>
        <AlertLink kind="confirm" />
      </Suspense>
      <AppFooter />
    </div>
  );
}
