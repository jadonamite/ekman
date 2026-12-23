"use client";

import { DotField } from "@/components/dots/dot-field";
import { DotText } from "@/components/dots/dot-text";
import { type Dot, dotsFor } from "@/lib/dots";
import { STORY } from "@/lib/hero-story";

const PER = 1_000;
const COLS = 16;
const { fund, returning } = STORY;

const total = dotsFor(fund, PER);
const leaving = dotsFor(returning.amount, PER);
const rows = Math.ceil(total / COLS);

/** Counts from the bottom left upwards. The last dots in the pile are the ones on their way back. */
const pile = Array.from({ length: rows * COLS }, (_, i): Dot => {
  const n = (rows - 1 - Math.floor(i / COLS)) * COLS + (i % COLS);
  if (n >= total) return undefined;
  return n < total - leaving ? "ink" : "ink/0.3";
});

const amount = (value: number) => value.toLocaleString("en-US");

/** The fund balance, then the same balance as a pile with the part ordered back shown lighter. */
export function SharesTile() {
  return (
    <>
      <DotText text={amount(fund)} minCols={0} />
      <div className="hidden text-xs leading-4 lg:block">
        <p className="mt-1 flex items-center justify-between whitespace-nowrap">
          in the fund
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-tile-ink" />= {amount(PER)}
          </span>
        </p>
        <DotField className="mt-2" cols={COLS} rows={rows} dots={pile} motion="fall" />
        <p className="mt-1 whitespace-nowrap">
          {amount(returning.amount)} back {returning.arrivesLong}
        </p>
      </div>
    </>
  );
}
