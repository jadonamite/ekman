"use client";

import { useEffect, useMemo, useState } from "react";
import { DotField } from "@/components/dots/dot-field";
import { money } from "@/components/dots/money";
import type { Dot } from "@/lib/dots";
import { STORY } from "@/lib/hero-story";

const PAYROLL = STORY.payouts[0];
const PER = 1_000;
const TOTAL = PAYROLL.amount / PER;
const ROWS = 2;
const COLS = TOTAL / ROWS;
const START_MS = 600;
const STEP_MS = 110;

/** The next payroll. Its cash fills up once, then the payout reads as ready. */
export function PayrollTile() {
  const [filled, setFilled] = useState(0);
  const ready = filled === TOTAL;

  useEffect(() => {
    if (ready) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(
      () => setFilled(still ? TOTAL : filled + 1),
      still ? 0 : filled === 0 ? START_MS : STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [filled, ready]);

  // Fills column by column, top dot first.
  const dots = useMemo(
    () => Array.from({ length: TOTAL }, (_, i): Dot => ((i % COLS) * ROWS + Math.floor(i / COLS) < filled ? "cash" : null)),
    [filled],
  );

  return (
    <>
      <p className="tnum font-mono text-base font-medium leading-6 lg:text-2xl lg:leading-6">{money(PAYROLL.amount)}</p>
      <div className="hidden lg:block">
        <p className="text-xs leading-4 opacity-70">Due {PAYROLL.due}</p>
        <div className="mt-2 rounded-lg bg-tile-ink px-2 py-1 [--dot-off:rgba(255,255,255,0.16)]">
          <DotField cols={COLS} rows={ROWS} dots={dots} />
        </div>
        <div className="mt-1 flex justify-between whitespace-nowrap text-xs leading-4">
          <span className="opacity-70">1 dot = {money(PER)}</span>
          <span className={`font-medium transition-opacity duration-300 motion-reduce:transition-none ${ready ? "" : "opacity-0"}`}>
            Ready
          </span>
        </div>
      </div>
    </>
  );
}
