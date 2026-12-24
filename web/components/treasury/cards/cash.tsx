"use client";

import { useMemo } from "react";
import { DotCard } from "@/components/dots/dot-card";
import { DotField } from "@/components/dots/dot-field";
import { DotText } from "@/components/dots/dot-text";
import { money, units } from "@/components/dots/money";
import { splitCash, splitDots } from "@/lib/cash-split";
import { formatUnits } from "@/lib/format";
import type { Overview } from "@/lib/types";

const COLS = 35;
const ROWS = 7;

interface Part {
  name: string;
  value: string;
  swatch: string;
}

/** Cash on hand, split into what the reserve needs and what is spare. */
export function CashCard({ overview, code }: { overview: Overview; code: string }) {
  const cash = BigInt(overview.plan.cash);
  const reserve = BigInt(overview.plan.reserve);
  const { dots, per } = useMemo(() => {
    const { needed, spare, missing } = splitCash(cash, reserve);
    return splitDots({ needed: units(needed), spare: units(spare), missing: units(missing) }, COLS, ROWS);
  }, [cash, reserve]);
  const { needed, spare, missing } = splitCash(cash, reserve);

  const parts: Part[] = [];
  if (missing > 0n) {
    // The figure above is the cash on hand, so this part gives its share of the reserve.
    const share = (cash * 100n) / reserve;
    if (cash > 0n) {
      parts.push({ name: "On hand", value: `${share || "Under 1"}% of ${formatUnits(reserve)}`, swatch: "bg-cash" });
    }
    parts.push({ name: "Still needed", value: formatUnits(missing), swatch: "bg-[var(--dot-off)]" });
  } else {
    parts.push({ name: "Needed", value: spare > 0n ? formatUnits(needed) : "All of it", swatch: "bg-cash" });
    parts.push({ name: "Spare", value: formatUnits(spare), swatch: "bg-cash opacity-40" });
  }

  return (
    <DotCard title="Cash" sub="Cash available in the treasury now">
      <DotText text={money(units(cash))} minCols={COLS} label={`${formatUnits(cash)} ${code} in cash`} />
      <div>
        <DotField
          cols={COLS}
          rows={ROWS}
          dots={dots}
          motion="fall"
          label={parts.map((p) => `${p.name}: ${p.value}`).join(", ")}
        />
        <dl className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm">
          {parts.map((p) => (
            <div key={p.name}>
              <dt className="flex items-center gap-2 text-ink-3">
                <span aria-hidden className={`h-2 w-2 rounded-full ${p.swatch}`} />
                {p.name}
              </dt>
              <dd className="font-medium tnum">{p.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-ink-3">
          The amount needed includes payouts due before cash sent to the fund could return, plus the safety margin.
          {cash + reserve > 0n && ` 1 dot represents ${per.toLocaleString("en-US")} ${code}.`}
        </p>
      </div>
    </DotCard>
  );
}
