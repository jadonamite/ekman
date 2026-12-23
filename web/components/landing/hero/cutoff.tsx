"use client";

import { useMemo, useSyncExternalStore } from "react";
import { DotField } from "@/components/dots/dot-field";
import { DotText } from "@/components/dots/dot-text";
import type { Dot } from "@/lib/dots";
import { STORY } from "@/lib/hero-story";

/** Width of "00:00" in dots. The row below uses the same grid, so its dots line up with the figures. */
const COLS = 25;
const STEP_MS = 60_000 / COLS;

const CLOSES = `${STORY.cutoffHour % 12 || 12}:00 ${STORY.cutoffHour < 12 ? "AM" : "PM"}`;

function msLeft() {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setHours(STORY.cutoffHour, 0, 0, 0);
  if (cutoff <= now) cutoff.setDate(cutoff.getDate() + 1);
  return cutoff.getTime() - now.getTime();
}

const stepsLeft = () => Math.ceil(msLeft() / STEP_MS);

/** Calls back each time one more step has passed. */
function subscribe(onStep: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => {
      onStep();
      wait();
    }, msLeft() % STEP_MS || STEP_MS);
  };
  wait();
  return () => clearTimeout(timer);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Hours and minutes until the next cut-off on the visitor's clock. Dots stay unlit until the page has loaded. */
export function CutoffTile() {
  const steps = useSyncExternalStore(subscribe, stepsLeft, () => null);
  const minutes = steps === null ? 0 : Math.ceil(steps / COLS);
  const lit = steps === null ? 0 : steps - (minutes - 1) * COLS;
  const text = steps === null ? "" : `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  const row = useMemo(() => Array.from({ length: COLS }, (_, i): Dot => (i < lit ? "ink" : null)), [lit]);

  return (
    <>
      <DotText text={text} minCols={COLS} />
      <div className="hidden pt-3 lg:block">
        <DotField cols={COLS} rows={1} dots={row} />
        <p className="pt-3 text-xs leading-4 whitespace-nowrap opacity-70">Closes {CLOSES}</p>
      </div>
    </>
  );
}
