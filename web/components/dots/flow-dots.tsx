"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { buckets, stackDots } from "@/lib/dots";
import type { Flow } from "@/lib/flow";
import { timeFrom } from "@/lib/format";
import { DotCard } from "./dot-card";
import { DotField } from "./dot-field";

const ROWS = 17;
const PITCH = 12;
const money = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Cash and fund shares through a period, as stacked columns of dots. */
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
  const { dots, per } = useMemo(() => stackDots(list, ROWS, at), [list, at]);
  const when = (t: number) =>
    days ? `Day ${Math.min(Math.round((flow.end - flow.start) / days), Math.floor((t - flow.start) / days) + 1)}` : timeFrom(t, flow.now, zone);
  const shown = at === null ? null : list[at];
  const paid = shown?.payouts.map((p) => `payout ${money(p.amount)}${p.missing ? `, ${money(p.missing)} short` : ""}`).join(", ");

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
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
    <DotCard title={title} sub={sub} aside={aside} className={className} left={`1 dot is ${money(per)}`} right={<Legend />}>
      <p className="min-h-[48px] text-sm leading-6 text-ink-2 tnum sm:min-h-[24px]" aria-live="polite">
        {shown ? (
          <>
            <span className="text-ink">{when(shown.to)}</span>
            {` · Cash ${money(shown.cash)} · Fund ${money(shown.fund)}`}
            {paid && ` · ${paid}`}
          </>
        ) : (
          <span className="text-ink-3">Point at a column, or use the arrow keys, for exact figures.</span>
        )}
      </p>
      <div>
        <div
          ref={box}
          role="group"
          tabIndex={0}
          aria-label={`${title}. ${sub}. Use the left and right arrow keys to read each point.`}
          className="touch-pan-y rounded-xl"
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setActive(null)}
          onKeyDown={key}
          onBlur={() => setActive(null)}
        >
          <DotField cols={cols} rows={ROWS} dots={dots} motion="fall" />
        </div>
        <div className="mt-3 flex justify-between text-xs text-ink-3 tnum">
          <span>{when(flow.start)}</span>
          <span className="hidden sm:inline">{when((flow.start + flow.end) / 2)}</span>
          <span>{when(flow.end)}</span>
        </div>
      </div>
    </DotCard>
  );
}

function Legend() {
  return (
    <span className="flex gap-4 font-normal text-ink-2">
      {[
        ["Cash", "var(--cash)"],
        ["Fund", "var(--shares)"],
        ["Payout", "var(--ink)"],
      ].map(([name, colour]) => (
        <span key={name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: colour }} aria-hidden />
          {name}
        </span>
      ))}
    </span>
  );
}
