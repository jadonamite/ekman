"use client";

import { useMemo } from "react";
import { DotCard } from "@/components/dots/dot-card";
import { DotField } from "@/components/dots/dot-field";
import { coverDots, coverPayouts, type Cover } from "@/lib/cover";
import type { Dot } from "@/lib/dots";
import type { Flow } from "@/lib/flow";
import { formatUnits, timeFrom } from "@/lib/format";
import type { Overview, Payout } from "@/lib/types";

const ROWS = 4;
const COLS = 40;
const PAID: Dot[] = Array<Dot>(COLS).fill("ink/0.75");
const UNLIT: Dot[] = Array<Dot>(COLS).fill(null);

/** The state of a payout, named after the last of its money to be ready. */
function stateOf(c: Cover, shortId: string | null): string {
  if (c.unknown > 0n) return `Depends on #${shortId}`;
  if (c.short > 0n) return `Short ${formatUnits(c.short)}`;
  if (c.fund > 0n) return c.fund === c.amount ? "In the fund" : `${formatUnits(c.fund)} in the fund`;
  if (c.returning > 0n) return c.returning === c.amount ? "Coming back" : `${formatUnits(c.returning)} coming back`;
  return "Ready";
}

function describe(c: Cover): string {
  const parts: [bigint, string][] = [
    [c.cash, "in cash"],
    [c.returning, "coming back"],
    [c.fund, "in the fund"],
    [c.short, "short"],
    [c.unknown, "not known yet"],
  ];
  return parts.flatMap(([v, name]) => (v > 0n ? [`${formatUnits(v)} ${name}`] : [])).join(", ");
}

/** One row per payout, filled as its cash becomes ready. */
export function PayoutsCard({
  overview,
  soFar,
  payouts,
  read,
  zone,
  code,
}: {
  overview: Overview;
  soFar: Flow | null;
  payouts: Payout[];
  read: number;
  zone: string;
  code: string;
}) {
  const { plan } = overview;
  const covers = useMemo(() => coverPayouts(payouts, plan), [payouts, plan]);
  const due = new Map(payouts.map((p) => [p.id, p.due]));
  const paid = [...(soFar?.payouts ?? [])].sort((a, b) => b.t - a.t).slice(0, ROWS);

  if (covers.length > 0) {
    const total = covers.reduce((sum, c) => sum + c.amount, 0n);
    return (
      <DotCard
        title="Payouts"
        sub={`${covers.length} scheduled, soonest first`}
        left={`1 dot represents ${100 / COLS}% of the payout amount`}
        right={`${formatUnits(total)} ${code}`}
      >
        <div>
          <ul className="space-y-6">
            {covers.slice(0, ROWS).map((c) => (
              <CoverRow key={c.id} cover={c} state={stateOf(c, plan.shortPayout)} when={`Due ${timeFrom(due.get(c.id)!, read, zone)}`} />
            ))}
          </ul>
          {covers.length > ROWS && <p className="mt-3 text-sm text-ink-3">and {covers.length - ROWS} more</p>}
        </div>
      </DotCard>
    );
  }

  if (paid.length > 0) {
    return (
      <DotCard title="Payouts" sub="Last paid" left="None scheduled" right={`Amounts in ${code}`}>
        <ul className="space-y-6">
          {paid.map((p) => (
            <Row
              key={p.id}
              id={p.id}
              amount={p.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              state="Paid"
              when={timeFrom(p.t, read, zone)}
              dots={PAID}
              label="Paid in full"
            />
          ))}
        </ul>
      </DotCard>
    );
  }

  return (
    <DotCard title="Payouts" sub="None scheduled">
      <p className="max-w-prose text-sm leading-relaxed text-ink-2">
        Each scheduled payout has a row of dots showing how much of its required cash is ready.
      </p>
      <div className="space-y-6">
        {Array.from({ length: ROWS }, (_, i) => (
          <DotField key={i} cols={COLS} rows={1} dots={UNLIT} />
        ))}
      </div>
    </DotCard>
  );
}

function CoverRow({ cover, state, when }: { cover: Cover; state: string; when: string }) {
  const dots = useMemo(() => coverDots(cover, COLS), [cover]);
  return (
    <Row
      id={cover.id}
      amount={formatUnits(cover.amount)}
      state={state}
      alert={cover.short > 0n}
      when={when}
      dots={dots}
      label={describe(cover)}
    />
  );
}

function Row({
  id,
  amount,
  state,
  alert = false,
  when,
  dots,
  label,
}: {
  id: string;
  amount: string;
  state: string;
  alert?: boolean;
  when: string;
  dots: Dot[];
  label: string;
}) {
  return (
    <li>
      <div className="flex flex-wrap justify-between gap-x-3 text-sm leading-5 tnum">
        <span className="font-medium">{amount}</span>
        <span className={alert ? "font-medium text-ink" : "text-ink-2"}>{state}</span>
      </div>
      <div className="mb-2 flex flex-wrap justify-between gap-x-3 text-xs leading-4 text-ink-3 tnum">
        <span>Payout #{id}</span>
        <span>{when}</span>
      </div>
      <DotField cols={COLS} rows={1} dots={dots} label={label} />
    </li>
  );
}
