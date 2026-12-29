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
      <LastUpdated date="29 December 2026" />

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

      <h2>If you turn on email alerts</h2>
      <p>
        We use your email address only to send the confirmation and the alerts for your treasury. The emails are delivered
        by Resend, which receives your address and their contents. Our service has no database: it stores the address
        encrypted in the data of a Stellar testnet account. Stopping alerts, from the link in any email or from your
        treasury, removes it from that account, but the encrypted copy remains in the ledger history.
      </p>

      <h2>If you give your treasury a payment name</h2>
      <p>The name and the treasury address it points to are public.</p>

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
