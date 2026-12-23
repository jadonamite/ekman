import type { Metadata } from "next";
import { LastUpdated } from "@/components/site/last-updated";
import { CONSENT_KEY } from "@/lib/consent-key";

export const metadata: Metadata = {
  title: "Cookies",
  description: "The one entry Ekman saves in your browser, what it is for, and how to remove it.",
  alternates: { canonical: "/cookies" },
};

export default function CookiesPage() {
  return (
    <>
      <h1>Cookies</h1>
      <LastUpdated date="22 December 2026" />

      <h2>What is saved</h2>
      <p>
        Ekman sets no cookies. It saves one entry in your browser&apos;s local storage, named <code>{CONSENT_KEY}</code>,
        which records whether you chose &quot;Accept all&quot; or &quot;Essential only&quot;. It stays until you clear this
        site&apos;s data in your browser.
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
