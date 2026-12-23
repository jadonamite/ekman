import type { Metadata } from "next";
import { LastUpdated } from "@/components/site/last-updated";
import { CONSENT_KEY, OWNER_KEY } from "@/lib/consent-key";

export const metadata: Metadata = {
  title: "Cookies",
  description: "The entries Ekman saves in your browser, what they are for, and how to remove them.",
  alternates: { canonical: "/cookies" },
};

export default function CookiesPage() {
  return (
    <>
      <h1>Cookies</h1>
      <LastUpdated date="23 December 2026" />

      <h2>What is saved</h2>
      <p>
        Ekman sets no cookies. It saves one entry in your browser&apos;s local storage, named <code>{CONSENT_KEY}</code>,
        which records whether you chose &quot;Accept all&quot; or &quot;Essential only&quot;. It stays until you clear this
        site&apos;s data in your browser.
      </p>
      <p>
        If you open a test treasury, a second entry named <code>{OWNER_KEY}</code> records its address and, unless you use
        a wallet, the test key that controls it. The page needs it to let you act as the owner. Clearing it means you can no
        longer control that treasury from this browser.
      </p>

      <h2>What the choice changes</h2>
      <p>
        Nothing today, because Ekman has no optional cookies. If we add any, they will load only for visitors who accepted
        them. You can change your choice in the footer of the home page.
      </p>

      <h2>Who runs Ekman</h2>
      <p>Ekman is operated by Namite Studio. Location: Remote.</p>
    </>
  );
}
