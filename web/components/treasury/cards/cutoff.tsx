"use client";

import { useEffect, useMemo, useState } from "react";
import { DotCard } from "@/components/dots/dot-card";
import { DotField } from "@/components/dots/dot-field";
import { DotText } from "@/components/dots/dot-text";
import type { Dot } from "@/lib/dots";
import { timeFrom } from "@/lib/format";
import type { Calendar, Overview } from "@/lib/types";

/** Chain time, moved forward by this browser's clock between reads. */
function useClock(read: number): number {
  const [now, setNow] = useState(read);
  useEffect(() => {
    const began = performance.now();
    setNow(read);
    const timer = setInterval(() => setNow(read + Math.floor((performance.now() - began) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [read]);
  return now;
}

const BLOCKS = { cols: 10, rows: 3 };

/** The next cut-off at or after `t`, on an open day. */
function nextCutoff(c: Calendar, t: number): number {
  let day = Math.max(0, Math.floor((t - c.epoch) / c.daySecs));
  while (c.closedMask & (1 << day % 7) || c.epoch + day * c.daySecs + c.cutoffSecs <= t) day += 1;
  return c.epoch + day * c.daySecs + c.cutoffSecs;
}

export function CutoffCard({ overview, read, zone }: { overview: Overview; read: number; zone: string }) {
  const { calendar } = overview;
  const now = useClock(read);
  const cutoff = nextCutoff(calendar, now);
  const left = cutoff - now;
  const long = calendar.daySecs > 5_940;
  const [a, b] = long ? [Math.floor(left / 3600), Math.floor((left % 3600) / 60)] : [Math.floor(left / 60), left % 60];
  const total = BLOCKS.cols * BLOCKS.rows;
  const lit = Math.min(total, Math.ceil((left / calendar.daySecs) * total));
  const blocks = useMemo(
    () => Array.from({ length: total }, (_, i): Dot => (i < total - lit ? null : i === total - lit ? "cash" : "ink")),
    [lit, total]
  );
  const day = Math.floor((cutoff - calendar.epoch) / calendar.daySecs);
  return (
    <DotCard
      title="Next cut-off"
      sub={`Fund day ${day}, closes ${timeFrom(cutoff, read, zone)}`}
      left={long ? "Hours and minutes left" : "Minutes and seconds left"}
      right={`Settles in ${calendar.settleDays} fund day${calendar.settleDays === 1 ? "" : "s"}`}
    >
      <DotText
        text={`${String(a).padStart(2, "0")}:${String(b).padStart(2, "0")}`}
        minCols={29}
        label={`${a} ${long ? "hours" : "minutes"} until the fund's cut-off`}
      />
      <DotField {...BLOCKS} dots={blocks} shape="block" />
    </DotCard>
  );
}
