import type { Metadata } from "next";
import { PillLink } from "@/components/kit/PillButton";
import { ExampleChart } from "@/components/landing/example-chart";
import { HeroTiles } from "@/components/landing/hero-tiles";
import { SweepTiming } from "@/components/landing/sweep-timing";
import { CookieBanner } from "@/components/site/cookie-banner";
import { LandingFooter } from "@/components/site/landing-footer";
import { LandingNav } from "@/components/site/landing-nav";
import { Preloader } from "@/components/site/preloader";

/** Refreshes the page daily, so the footer year stays current. */
export const revalidate = 86400;

export const metadata: Metadata = {
  title: { absolute: "Ekman · Treasury management for scheduled payouts" },
  description:
    "Ekman helps businesses manage USDC held for upcoming payouts. It moves the excess into a tokenized money-market fund and plans around the fund's cut-off times and settlement delays.",
  alternates: { canonical: "/" },
};

const RULES: [string, string][] = [
  ["Approval", "Only approved addresses can hold the fund's shares. Ekman checks whether its treasury has approval before placing an order. If a subscription settles without the required approval, the money comes back as cash."],
  ["Cut-off", "Orders placed after the fund's daily cut-off wait until the next fund day. Ekman accounts for this additional delay before moving cash out of the treasury."],
  ["Settlement", "Subscriptions and redemptions take time to settle. Ekman schedules redemptions early enough for cash to arrive before the payouts that need it."],
  ["Freeze", "If the fund freezes the treasury's shares, those shares can no longer be used to cover payouts. Ekman excludes them from the available balance and identifies the first payout that would be short."],
  ["Clawback", "The fund may take back shares. Ekman reads the actual token balance whenever it plans a sweep, so any change to the balance is reflected in its next decision."],
];

const H2 = "max-w-3xl text-[clamp(2rem,4vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.035em]";
const LEAD = "mt-6 max-w-prose space-y-4 text-base leading-relaxed text-ink-2";

export default function LandingPage() {
  return (
    <>
      <Preloader />
      <div className="act-light dotgrid dotgrid-light">
        <LandingNav />
        <section className="relative mx-auto flex min-h-[704px] w-full max-w-7xl items-center justify-center overflow-hidden px-4 py-32 sm:px-8 lg:min-h-[672px] lg:py-24">
          <HeroTiles />
          <div className="relative z-10 mx-auto max-w-[20rem] pb-8 text-center sm:max-w-md lg:max-w-2xl lg:pb-0">
            <h1 className="text-[clamp(2.25rem,5.4vw,4.25rem)] font-bold leading-[0.98] tracking-[-0.04em]">
              Keep cash for payouts. Put the rest in the fund.
            </h1>
            <p className="mx-auto mt-6 max-w-md text-base leading-relaxed text-ink-2">
              Ekman manages the USDC your business needs for upcoming payouts and moves the excess into a tokenized
              money-market fund. It accounts for the fund&apos;s daily cut-off and settlement time when planning each
              transfer.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <PillLink href="/treasury">Open a treasury</PillLink>
              <PillLink href="/#timing" variant="ghost" chip={false}>
                How the timing works
              </PillLink>
            </div>
            <p className="mt-6 text-sm text-ink-3">Running on Stellar testnet with a stand-in fund and test USDC.</p>
          </div>
        </section>
      </div>

      <main className="dotgrid dotgrid-dark bg-plane">
        <Band id="what">
          <h2 className={H2}>Ekman moves spare cash around your upcoming payouts.</h2>
          <div className={LEAD}>
            <p>
              Schedule payroll, supplier payments and withdrawals in advance. Ekman calculates how much USDC those payouts
              will require and keeps it available. The remaining balance can move into a tokenized money-market fund. Funds
              like these usually hold cash and short-term government debt.
            </p>
            <p>
              When a payout approaches, Ekman redeems the necessary fund shares early enough to account for the fund&apos;s
              settlement time.
            </p>
          </div>
          <div className="mt-12">
            <ExampleChart />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-ink-3">
                An example with 96,000 USDC in cash and three scheduled payouts over 14 fund days.
              </p>
              <PillLink href="/example" variant="ghost" chip={false}>
                See an example
              </PillLink>
            </div>
          </div>
        </Band>

        <Band id="timing">
          <h2 className={H2}>Every transfer accounts for the fund&apos;s cut-off and settlement time.</h2>
          <div className={LEAD}>
            <p>
              The fund accepts orders once a day and settles them later. This means money sent to the fund cannot be
              withdrawn immediately.
            </p>
            <p>
              Before moving any cash, Ekman calculates when it could become available again. It keeps enough cash available
              to cover payouts due before that time, including the safety margin.
            </p>
          </div>
          <SweepTiming />
        </Band>

        <Band id="rules">
          <h2 className={H2}>Ekman plans around the rules of the fund it uses.</h2>
          <p className={LEAD}>
            Tokenized money-market funds have their own requirements for who can hold their shares and how orders are
            processed. Ekman&apos;s treasury contract accounts for these restrictions when deciding whether to move cash into
            or out of the fund.
          </p>
          <dl className="mt-12 overflow-hidden rounded-xl border border-rule bg-surface">
            {RULES.map(([rule, text]) => (
              <div key={rule} className="grid gap-2 border-t border-rule p-4 first:border-t-0 sm:grid-cols-[12rem_1fr] sm:gap-6 sm:px-8 sm:py-6">
                <dt className="text-xl font-semibold tracking-tight">{rule}</dt>
                <dd className="max-w-prose text-base leading-relaxed text-ink-2">{text}</dd>
              </div>
            ))}
          </dl>
        </Band>

        <section className="relative flex min-h-[480px] items-center justify-center overflow-hidden px-4 py-24 text-center">
          <p aria-hidden className="ghost-word pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            Ekman
          </p>
          <div className="relative">
            <h2 className="mx-auto max-w-3xl text-[clamp(2.25rem,5vw,4rem)] font-semibold leading-[1] tracking-[-0.04em]">
              See how Ekman manages a treasury.
            </h2>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <PillLink href="/treasury">Open a treasury</PillLink>
              <PillLink href="/example" variant="ghost" chip={false}>
                See an example
              </PillLink>
            </div>
          </div>
        </section>

        <LandingFooter />
      </main>
      <CookieBanner />
    </>
  );
}

function Band({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 py-16 sm:scroll-mt-0 sm:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}
