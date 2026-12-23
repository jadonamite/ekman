import type { Metadata } from "next";
import Link from "next/link";
import { LastUpdated } from "@/components/site/last-updated";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Ekman does and does not collect. No accounts, no analytics and no session recording.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy</h1>
      <LastUpdated date="23 December 2026" />

      <h2>Who runs Ekman</h2>
      <p>Ekman is operated by Namite Studio. Location: Remote.</p>

      <h2>What we collect</h2>
      <p>
        Ekman has no accounts, analytics or session recording. Your cookie choice, and the test treasury you open, are saved
        in your own browser, as the <Link href="/cookies">cookie policy</Link> explains.
      </p>

      <h2>If you open a test treasury</h2>
      <p>
        The treasury and everything it does are recorded on Stellar testnet under your test address, where anyone can read
        them and nobody can delete them. If you use a test key, it is created in your browser and is never sent to us. If
        you use the Varial wallet, we receive the address you share and the transactions you sign.
      </p>

      <h2>What your browser contacts</h2>
      <p>
        Pages, fonts and data come from this site. When you open a treasury, our server passes your
        test address and IP address to our own service, hosted on Render. It keeps the IP address in memory for up to an
        hour to limit how many treasuries one visitor can open. Our server also reads the contracts from a Stellar testnet
        RPC, which sees our server and not you. Like any web host, the server that delivers these pages receives your IP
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
