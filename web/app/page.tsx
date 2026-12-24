import type { Metadata } from "next";
import { PillLink } from "@/components/kit/PillButton";
import { ExampleChart } from "@/components/landing/example-chart";
import { HeroTiles } from "@/components/landing/hero-tiles";
import { SweepTiming } from "@/components/landing/sweep-timing";
import { LandingFooter } from "@/components/site/landing-footer";
import { LandingNav } from "@/components/site/landing-nav";
import { Preloader } from "@/components/site/preloader";

/** Refreshes the page daily, so the footer year stays current. */
export const revalidate = 86400;

export const metadata: Metadata = {
  title: { absolute: "Ekman · Keep cash for payouts, put the rest in the fund" },
  description:
    "Ekman holds the cash your next payouts need and moves the rest into a tokenized money-market fund, timed to its daily cut-off and settlement delay.",
  alternates: { canonical: "/" },
};

const RULES: [string, string][] = [
  ["Approval", "Only approved holders can own the shares. Ekman checks its approval before each order, and a subscription that settles without it comes back as cash."],
  ["Cut-off", "Orders after the cut-off wait for the next fund day. Ekman counts that extra day before it lets any cash go."],
  ["Settlement", "Cash and shares arrive a day or more after an order. Redemptions leave in time for the cash to land before the payout."],
  ["Freeze", "When the fund freezes the treasury, its shares stop counting towards payouts, and the dashboard names the first payout that would be short."],
  ["Clawback", "The fund can take shares back. Ekman reads its balance from the token each time it plans, so the next move uses what is really there."],
];

const H2 = "max-w-3xl text-[clamp(2rem,4vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.035em]";
const LEAD = "mt-6 max-w-prose text-base leading-relaxed text-ink-2";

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
              Ekman holds the USDC your next payouts need and moves the rest into a tokenized money-market fund, timed to
              the fund&apos;s daily cut-off and settlement delay.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <PillLink href="/treasury">Open a treasury</PillLink>
              <PillLink href="/#timing" variant="ghost" chip={false}>
                How a sweep is timed
              </PillLink>
            </div>
            <p className="mt-6 text-sm text-ink-3">Running on Stellar testnet with a stand-in fund and a test dollar</p>
          </div>
        </section>
      </div>

      <main className="dotgrid dotgrid-dark bg-plane">
        <Band id="what">
          <h2 className={H2}>Spare cash goes to the fund and is back before the payout.</h2>
          <p className={LEAD}>
            Put payroll, supplier bills and withdrawals on a schedule. Ekman works out how much of your balance they need,
            and when. It sends the rest to the fund and redeems shares in time for each due date.
          </p>
          <div className="mt-12">
            <ExampleChart />
            <p className="mt-4 text-sm text-ink-3">An example with 96,000 in cash and three payouts over 14 fund days.</p>
          </div>
        </Band>

        <Band id="timing">
          <h2 className={H2}>Every order is timed to the fund&apos;s cut-off.</h2>
          <p className={LEAD}>
            The fund takes orders once a day and settles them later. Before cash leaves, Ekman works out the earliest it
            could be back, and keeps enough on hand for the payouts due before then.
          </p>
          <SweepTiming />
        </Band>

        <Band id="rules">
          <h2 className={H2}>It works inside the fund&apos;s rules.</h2>
          <p className={LEAD}>
            A tokenized fund decides who can hold its shares and when they move. The Ekman treasury is a contract that
            plans around those decisions.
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
              See what the treasury does next.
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
    </>
  );
}

function Band({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 py-16 sm:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}
