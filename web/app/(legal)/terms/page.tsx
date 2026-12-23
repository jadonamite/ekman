import type { Metadata } from "next";
import { LastUpdated } from "@/components/site/last-updated";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using Ekman, a treasury demonstration on Stellar testnet run by Namite Studio.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <>
      <h1>Terms</h1>
      <LastUpdated date="23 December 2026" />

      <h2>Who runs Ekman</h2>
      <p>Ekman is operated by Namite Studio. Location: Remote. By using this site you agree to these terms.</p>

      <h2>Test assets only</h2>
      <p>
        Ekman runs on Stellar testnet. The test dollar and the fund shares are stand-ins that we issue for the
        demonstration. They have no value and cannot be exchanged for money. The fund on this site is not a real fund, and
        nothing here is financial advice or an offer to invest.
      </p>

      <h2>What the site does</h2>
      <p>
        The dashboard shows what the Ekman contracts on testnet report. Projections assume that sweeps run and orders
        settle on time, so what happens on the network can differ.
      </p>

      <h2>If you open a test treasury</h2>
      <p>
        You control it with your wallet or with a test key saved in your browser. We do not have that key and cannot
        recover it. Do not send real assets to a test address or to a treasury opened here. We may limit how many
        treasuries are opened, and stop looking after old ones.
      </p>

      <h2>Changes and faults</h2>
      <p>
        The site is provided as is, without a warranty. Testnet is reset from time to time, and the site or the network
        can be unavailable or wrong. We may change or remove the demonstration at any time.
      </p>
    </>
  );
}
