import Link from "next/link";
import { FooterConsent } from "./footer-consent";
import { LogoLockup } from "./logo";

const LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/cookies", label: "Cookies" },
];

export function LandingFooter() {
  return (
    <footer className="px-4 pb-8 sm:px-8">
      <div className="mx-auto grid w-full max-w-7xl gap-8 rounded-[28px] border border-rule bg-surface p-6 sm:p-12 md:grid-cols-3">
        <div>
          <LogoLockup />
          <p className="mt-4 font-mono text-xs uppercase tracking-[0.16em] text-ink-3">
            © {new Date().getFullYear()} NAMITE STUDIOS
          </p>
        </div>
        <nav aria-label="Legal" className="flex gap-6 md:justify-center">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex min-h-[44px] min-w-[44px] items-center text-sm text-ink-2 transition-colors hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
        <FooterConsent />
      </div>
    </footer>
  );
}
