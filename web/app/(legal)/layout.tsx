import Link from "next/link";
import { CookieBanner } from "@/components/site/cookie-banner";
import { AppFooter } from "@/components/site/app-footer";
import { LogoLockup } from "@/components/site/logo";

/** Refreshes the page daily, so the footer year stays current. */
export const revalidate = 86400;

const PAGES = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/cookies", label: "Cookies" },
];

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dotgrid dotgrid-dark flex min-h-screen flex-col">
      <header className="border-b border-rule bg-plane">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 sm:px-6 py-4">
          <Link href="/" aria-label="Ekman home" className="inline-flex min-h-[44px] items-center">
            <LogoLockup variant="white" height={24} />
          </Link>
          <nav aria-label="Legal navigation" className="flex gap-4">
            {PAGES.map((page) => (
              <Link
                key={page.href}
                href={page.href}
                className="inline-flex min-h-[44px] min-w-[44px] items-center text-sm text-ink-3 transition-colors hover:text-ink"
              >
                {page.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <article
          className="
            [&_h1]:text-display-sm [&_h1]:font-semibold [&_h1]:tracking-tight
            [&_h2]:mt-12 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight
            [&_p]:mt-4 [&_p]:text-base [&_p]:leading-relaxed [&_p]:text-ink-2
            [&_li]:mt-3 [&_li]:text-base [&_li]:leading-relaxed [&_li]:text-ink-2
            [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6
            [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4
            [&_code]:font-mono [&_code]:text-sm [&_code]:text-ink
          "
        >
          {children}
        </article>
      </main>

      <AppFooter />
      <CookieBanner />
    </div>
  );
}
