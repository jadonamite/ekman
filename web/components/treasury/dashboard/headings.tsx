import type { ReactNode } from "react";
import { PillLink } from "@/components/kit/PillButton";
import { Address } from "@/components/site/wallet-bar";
import { contractUrl, describeNextMove, formatUnits, timeFrom, zoneName } from "@/lib/format";
import type { Overview, TreasurySnapshot } from "@/lib/types";
import { Eyebrow, ExternalLink, Message } from "../parts";

/** Marks the recorded run as an example. */
export function ExampleNote({ hasOwn }: { hasOwn: boolean }) {
  return (
    <section className="dot-card flex flex-wrap items-center justify-between gap-6 p-4 sm:p-6">
      <div className="max-w-xl">
        <h2 className="text-xl font-semibold tracking-tight">This is an example</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          It shows a treasury from a test run on 29 December 2026. Yours starts with no scheduled payouts, and only you control it.
        </p>
      </div>
      <PillLink href="/treasury">{hasOwn ? "Go to your treasury" : "Open your own"}</PillLink>
    </section>
  );
}

const H1 = "max-w-4xl text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]";
const HEAD_ROW = "flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink-3";

export function ReadAt({ snap, stale, zone }: { snap: TreasurySnapshot; stale: boolean; zone: string }) {
  const now = snap.fetchedAt;
  return (
    <span aria-live="polite">
      {stale ? "Could not refresh. Showing" : "Read at"} {timeFrom(now, now, zone)} {zoneName(now, zone)}
    </span>
  );
}

const EMPTY = {
  yours: {
    headline: "Your treasury is empty",
    why: "Add USDC from your wallet. Ekman keeps enough for your payouts and moves the rest into the fund.",
  },
  theirs: { headline: "This treasury is empty", why: "Its owner has not added any USDC yet." },
};


export function NextMove({
  sample,
  zone,
  snap,
  overview,
  empty,
  children,
}: {
  sample: boolean;
  zone: string;
  snap: TreasurySnapshot;
  overview: Overview | null;
  /** Whose empty treasury this is, if it holds nothing. */
  empty: "yours" | "theirs" | null;
  children: ReactNode;
}) {
  const orders = snap.openOrders.status === "ready" ? snap.openOrders.data : [];
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const move = empty ? EMPTY[empty] : overview ? describeNextMove(overview, snap.fetchedAt, zone, orders, payouts) : null;
  return (
    <div className="space-y-4">
      {sample && <span className="inline-block rounded-full bg-ink px-3 py-1 text-xs font-medium text-plane">Sample data</span>}
      <h1 className={H1}>{move?.headline ?? "Dashboard"}</h1>
      {move && <p className="max-w-prose text-base leading-relaxed text-ink-2">{move.why}</p>}
      <div className={HEAD_ROW}>{children}</div>
    </div>
  );
}

/** Everything the treasury holds, and where to find it on the network. */
export function Balance({ snap, overview, children }: { snap: TreasurySnapshot; overview: Overview | null; children: ReactNode }) {
  const plan = overview?.plan;
  const moving = plan ? BigInt(plan.pendingCashIn) + BigInt(plan.pendingSubscriptions) : 0n;
  const parts: [string, bigint][] = plan
    ? [
        ["Cash", BigInt(plan.cash)],
        [plan.frozen ? "Frozen" : "Fund", BigInt(plan.shareValue)],
        ["Moving", moving],
      ]
    : [];
  const total = parts.reduce((sum, [, value]) => sum + value, 0n);
  return (
    <div className="space-y-4">
      <h1 className={`${H1} tnum`}>
        {plan ? (
          <>
            <span className="sr-only">Treasury balance: </span>
            {formatUnits(total)} {snap.cashCode}
          </>
        ) : (
          "Treasury"
        )}
      </h1>
      {plan && (
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-base leading-relaxed text-ink-2 tnum">
          {parts.map(([name, value]) => (
            <span key={name}>
              {name} {formatUnits(value)}
            </span>
          ))}
        </p>
      )}
      <div className={HEAD_ROW}>{children}</div>
      {snap.treasury && (
        <div className={HEAD_ROW}>
          <span className="inline-flex items-center gap-3">
            Treasury address
            <Address address={snap.treasury} whose="the treasury" />
          </span>
          <ExternalLink href={contractUrl(snap.treasury)}>Treasury contract</ExternalLink>
        </div>
      )}
    </div>
  );
}

export function NotDeployed() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Eyebrow>Stellar testnet</Eyebrow>
        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          No treasury is deployed yet
        </h1>
      </div>
      <Message title="Deploy one to testnet">
        Run <code className="font-mono text-ink">pnpm demo</code> from the repository, then reload this page. Cash, fund
        shares, payouts and orders will be read from the new contract.
      </Message>
    </div>
  );
}
