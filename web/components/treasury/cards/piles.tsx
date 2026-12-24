"use client";

import { useMemo } from "react";
import { DotCard } from "@/components/dots/dot-card";
import { DotField } from "@/components/dots/dot-field";
import { money, units } from "@/components/dots/money";
import { dotsFor, dotValue, type Dot } from "@/lib/dots";
import type { Overview } from "@/lib/types";

const PILE_COLS = 7;
const PILE_ROWS = 13;
const GAP = 3;

/** Where the money is. Dots drop into a pile when money arrives there. */
export function PilesCard({ overview, code }: { overview: Overview; code: string }) {
  const { plan } = overview;
  const toCash = units(plan.pendingCashIn);
  const toFund = units(plan.pendingSubscriptions);
  const piles = [
    { name: "Cash", parts: [["cash", units(plan.cash)]] as [string, number][] },
    { name: plan.frozen ? "Frozen" : "Fund", parts: [[plan.frozen ? "critical" : "shares", units(plan.shareValue)]] as [string, number][] },
    { name: "Moving", parts: [["cash/0.55", toCash], ["shares/0.55", toFund]] as [string, number][] },
  ];
  const amounts = piles.map((p) => p.parts.reduce((sum, [, v]) => sum + v, 0));
  const total = amounts.reduce((a, b) => a + b, 0);
  const per = dotValue(Math.max(...amounts, 1), PILE_COLS * PILE_ROWS - 1);
  const cols = PILE_COLS * 3 + GAP * 2;
  const key = JSON.stringify([piles, per]);
  const dots = useMemo(() => {
    const out: Dot[] = Array<Dot>(cols * PILE_ROWS).fill(undefined);
    piles.forEach((pile, p) => {
      const tones = pile.parts.flatMap(([tone, v]) => Array<string>(dotsFor(v, per)).fill(tone));
      for (let i = 0; i < PILE_COLS * PILE_ROWS; i++) {
        const row = PILE_ROWS - 1 - Math.floor(i / PILE_COLS);
        out[row * cols + p * (PILE_COLS + GAP) + (i % PILE_COLS)] = tones[i] ?? null;
      }
    });
    return out;
    // `key` holds every value the piles are made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <DotCard
      title="Where the money is"
      sub={total > 0 ? `1 dot represents ${money(per)} ${code}` : undefined}
      left="Total"
      right={`${money(total)} ${code}`}
    >
      <div>
        <DotField
          cols={cols}
          rows={PILE_ROWS}
          dots={dots}
          motion="fall"
          label={piles.map((p, i) => `${p.name} ${money(amounts[i])}`).join(", ")}
        />
        <div className="mt-3 grid text-center text-sm text-ink-3" style={{ gridTemplateColumns: `${PILE_COLS}fr ${GAP}fr ${PILE_COLS}fr ${GAP}fr ${PILE_COLS}fr` }}>
          {piles.map((p, i) => (
            <span key={p.name} style={{ gridColumn: i * 2 + 1 }}>
              {p.name}
              <span className="block text-xs text-ink tnum">{money(amounts[i])}</span>
            </span>
          ))}
        </div>
      </div>
    </DotCard>
  );
}
