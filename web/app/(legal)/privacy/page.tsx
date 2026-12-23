import type { Metadata } from "next";
import Link from "next/link";
import { LastUpdated } from "@/components/site/last-updated";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Ekman does and does not collect. No accounts, no analytics and no third-party requests from your browser.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy</h1>
      <LastUpdated date="22 December 2026" />

      <h2>Who runs Ekman</h2>
      <p>Ekman is operated by Namite Studio. Location: Remote.</p>

      <h2>What we collect</h2>
      <p>
        Ekman has no accounts, forms for visitors, analytics or session recording. Your cookie choice is saved in your own
        browser, as the <Link href="/cookies">cookie policy</Link> explains.
      </p>

      <h2>What your browser contacts</h2>
      <p>
        Pages, fonts and data all come from this site. Our server reads the contracts from a Stellar testnet RPC, so that
        service sees our server and not you. Like any web host, the server that delivers these pages receives your IP
        address with each request.
      </p>

      <h2>Public ledger data</h2>
      <p>
        Addresses, payouts and transactions on Stellar testnet are public. The dashboard shows them and links to
        stellar.expert, which has its own privacy policy.
      </p>
    </>
  );
}
