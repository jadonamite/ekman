"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { bandDots, buckets, type Bucket } from "@/lib/dots";
import type { Flow } from "@/lib/flow";
import { timeFrom } from "@/lib/format";
import { DotCard } from "./dot-card";
import { DotField } from "./dot-field";

const PITCH = 12;
const money = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

const BANDS: { name: string; tone: string; rows: number; read: (b: Bucket) => { amount: number; missing?: number } }[] = [
  { name: "Fund", tone: "shares", rows: 9, read: (b) => ({ amount: b.fund }) },
  { name: "Cash", tone: "cash", rows: 9, read: (b) => ({ amount: b.cash }) },
  {
    name: "Payouts",
    tone: "ink",
    rows: 5,
    read: (b) => ({ amount: sum(b.payouts.map((p) => p.amount)), missing: sum(b.payouts.map((p) => p.missing)) }),
  },
];
const ROW = "grid gap-x-4 gap-y-2 sm:grid-cols-[96px_minmax(0,1fr)]";

/** Fund, cash and payouts through a period: three bands on one time axis, each with its own scale. */
export function FlowDots({
  flow,
  zone,
  title,
  sub,
  aside,
  days,
  className,
}: {
  flow: Flow;
  zone: string;
  title: string;
  sub: string;
  aside?: ReactNode;
  /** Length of a fund day, to label an example "Day 1, Day 2" instead of with times. */
  days?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(48);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setCols(Math.max(20, Math.floor(entry.contentRect.width / PITCH))));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const list = useMemo(() => buckets(flow, cols), [flow, cols]);
  const at = active === null ? null : Math.min(active, cols - 1);
  const bands = useMemo(
    () => BANDS.map((band) => ({ ...band, ...bandDots(list.map(band.read), band.tone, band.rows, at) })),
    [list, at],
  );
  const short = flow.payouts.some((p) => p.missing > 0);
  const when = (t: number) =>
    days ? `Day ${Math.min(Math.round((flow.end - flow.start) / days), Math.floor((t - flow.start) / days) + 1)}` : timeFrom(t, flow.now, zone);
  const shown = at === null ? null : list[at];
  const paid = shown?.payouts.map((p) => `payout ${money(p.amount)}${p.missing ? `, ${money(p.missing)} short` : ""}`).join(", ");

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || e.clientX < r.left) return setActive(null);
    setActive(Math.min(cols - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * cols))));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") setActive(null);
    if (!step) return;
    e.preventDefault();
    setActive((v) => Math.min(cols - 1, Math.max(0, (v ?? (step > 0 ? -1 : cols)) + step)));
  };

  return (
    <DotCard title={title} sub={sub} aside={aside} className={className}>
      <p className="min-h-[48px] text-sm leading-6 text-ink-2 tnum sm:min-h-[24px]" aria-live="polite">
        {shown ? (
          <>
            <span className="text-ink">{when(shown.to)}</span>
            {` · Cash ${money(shown.cash)} · Fund ${money(shown.fund)}`}
            {paid && ` · ${paid}`}
          </>
        ) : (
          <span className="text-ink-3">Point at a column, or use the arrow keys, for exact figures. A faint dot is part of one.</span>
        )}
      </p>
      <div>
        <div
          role="group"
          tabIndex={0}
          aria-label={`${title}. ${sub}. Use the left and right arrow keys to read each point.`}
          className="flex touch-pan-y flex-col gap-4 rounded-xl"
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setActive(null)}
          onKeyDown={key}
          onBlur={() => setActive(null)}
        >
          {bands.map(({ name, rows, dots, per }, i) => (
            <div key={name} className={ROW}>
              <div className="flex items-baseline justify-between gap-x-3 text-xs text-ink-3 tnum sm:flex-col sm:justify-start">
                <span className="text-sm text-ink">{name}</span>
                <span>{per === null ? "Nothing to show" : `1 dot is ${money(per)}`}</span>
                {name === "Payouts" && short && <span>Red is missing</span>}
              </div>
              <div ref={i === 0 ? box : undefined} className="min-w-0">
                <DotField
                  cols={cols}
                  rows={rows}
                  dots={dots}
                  motion="fall"
                  label={per === null ? `${name}: nothing to show` : `${name} over the period, 1 dot is ${money(per)}`}
                />
              </div>
            </div>
          ))}
        </div>
        <div className={`mt-3 ${ROW}`}>
          <div className="flex justify-between text-xs text-ink-3 tnum sm:col-start-2">
            <span>{when(flow.start)}</span>
            <span className="hidden sm:inline">{when((flow.start + flow.end) / 2)}</span>
            <span>{when(flow.end)}</span>
          </div>
        </div>
      </div>
    </DotCard>
  );
}
