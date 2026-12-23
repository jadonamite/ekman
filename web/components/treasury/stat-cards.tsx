"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { curve, highest, valueAt, type Flow, type Series } from "@/lib/flow";
import { formatUnits, timeFrom } from "@/lib/format";
import type { Overview, Payout } from "@/lib/types";

const HEIGHT = 128;
const TOP = 16;
const BASE = 104;
const LEFT = 4;
const GLOW = 16;
const BARS_SHOWN = 8;
const BAR_MAX = 100;

const toRaw = (v: number) => BigInt(Math.round(v * 10_000_000));
/** An amount without empty decimals, for running text. */
const plain = (raw: bigint | string) => formatUnits(raw).replace(/\.00$/, "");
const count = (n: number) => `${n} ${n === 1 ? "payout" : "payouts"}`;

export function StatCards({
  overview,
  soFar,
  payouts,
  now,
  zone,
  cashCode,
  shareCode,
}: {
  overview: Overview;
  soFar: Flow | null;
  payouts: Payout[];
  now: number;
  zone: string;
  cashCode: string;
  shareCode: string;
}) {
  const { plan, nav } = overview;
  const line = { flow: soFar, now, zone, cashCode };
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card
        title="Cash"
        label="On hand"
        value={formatUnits(plan.cash)}
        foot={
          <>
            Reserve is {formatUnits(plan.reserve)}.
            {BigInt(plan.pendingCashIn) > 0n && ` ${formatUnits(plan.pendingCashIn)} is coming back from the fund.`}
          </>
        }
      >
        <LineGraph {...line} name="Cash on hand" series={soFar?.cash} raw={plan.cash} stroke="var(--cash-line)" fill="var(--cash)" fillOpacity={0.55} />
      </Card>

      <Card
        title={plan.frozen ? "Fund shares, not usable" : "Fund shares"}
        label="Value in the fund"
        value={formatUnits(plan.shareValue)}
        foot={
          <>
            {formatUnits(plan.shares)} {shareCode} at {formatUnits(nav, 4)} each.
            {BigInt(plan.pendingSubscriptions) > 0n && ` ${formatUnits(plan.pendingSubscriptions)} is on its way in.`}
          </>
        }
      >
        <LineGraph
          {...line}
          name={plan.frozen ? "Value of fund shares, not usable" : "Value of fund shares"}
          series={soFar?.fund}
          raw={plan.shareValue}
          stroke={plan.frozen ? "var(--critical)" : "var(--fund-line)"}
          fill={plan.frozen ? "var(--critical)" : "var(--shares)"}
          fillOpacity={plan.frozen ? 0.12 : 0.28}
          fadeIn
        />
      </Card>

      <PayoutCard payouts={payouts} soFar={soFar} shortId={plan.shortPayout} now={now} zone={zone} cashCode={cashCode} />
    </div>
  );
}

function Card({ title, label, value, foot, children }: { title: string; label: string; value: string; foot?: ReactNode; children: ReactNode }) {
  return (
    <section className="graph-card flex min-w-0 flex-col p-4 sm:p-6">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-4 text-xs text-ink-3">{label}</p>
      {/* The figure shrinks only when a long amount would not fit the card. */}
      <div className="mt-1" style={{ containerType: "inline-size" }}>
        <p
          className="whitespace-nowrap font-semibold leading-none tracking-[-0.04em] text-ink"
          style={{ fontSize: `min(clamp(1.75rem, 3vw, 2.5rem), ${(100 / (value.length * 0.6)).toFixed(2)}cqi)` }}
        >
          {value}
        </p>
      </div>
      <div className="mt-4">{children}</div>
      {foot && <p className="mt-4 text-sm leading-relaxed text-ink-3">{foot}</p>}
    </section>
  );
}

/** A tooltip that slides along its own width, so it never leaves the graph. */
function Pill({ at, top, below = false, amount, time }: { at: number; top: number; below?: boolean; amount: string; time: string }) {
  const share = Math.min(1, Math.max(0, at)) * 100;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 flex gap-2 whitespace-nowrap rounded-full bg-[#0a0a0a] px-3 py-1 text-xs font-medium text-white tnum"
      style={{ left: `${share}%`, top, transform: `translate(-${share}%, ${below ? "0" : "-100%"})` }}
    >
      <span>{amount}</span>
      <span className="font-normal opacity-70">{time}</span>
    </div>
  );
}

function LineGraph({
  flow,
  series,
  raw,
  name,
  now,
  zone,
  cashCode,
  stroke,
  fill,
  fillOpacity,
  fadeIn = false,
}: {
  flow: Flow | null;
  series: Series | undefined;
  raw: string;
  name: string;
  now: number;
  zone: string;
  cashCode: string;
  stroke: string;
  fill: string;
  fillOpacity: number;
  fadeIn?: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const value = Number(BigInt(raw)) / 10_000_000;
  const s: Series = series ?? { from: value, steps: [] };
  const start = flow?.start ?? now - 1;
  const span = Math.max(1, (flow?.end ?? now) - start);
  const right = Math.max(LEFT + 1, width - GLOW);
  // A flat line sits mid-height; a line with changes uses the full height from zero.
  const max = highest(s) * (s.steps.length ? 1 : 1.6) || 1;
  const x = (t: number) => LEFT + ((t - start) / span) * (right - LEFT);
  const y = (v: number) => BASE - (v / max) * (BASE - TOP);
  const { line, yAt } = curve(s, x, y, LEFT, right);
  const endY = yAt(right);

  const px = hover === null ? null : Math.min(right, Math.max(LEFT, hover));
  const t = px === null ? now : start + ((px - LEFT) / (right - LEFT)) * span;
  const move = (e: PointerEvent<HTMLDivElement>) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left);

  const summary = flow
    ? `${name}: ${formatUnits(toRaw(s.from))} at ${timeFrom(start, now, zone)}, ${formatUnits(raw)} ${cashCode} now, ${formatUnits(toRaw(highest(s)))} at its highest.`
    : `${name}: ${formatUnits(raw)} ${cashCode} now.`;

  return (
    <div
      ref={box}
      className="relative touch-pan-y"
      style={{ height: HEIGHT }}
      onPointerDown={move}
      onPointerMove={move}
      onPointerLeave={() => setHover(null)}
      onPointerCancel={() => setHover(null)}
    >
      <svg role="img" aria-label={summary} width="100%" height={HEIGHT} className="block overflow-visible">
        {width > 0 && (
          <>
            <defs>
              <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={TOP} y2={BASE}>
                <stop offset="0" style={{ stopColor: fill, stopOpacity: fillOpacity }} />
                <stop offset="1" style={{ stopColor: fill, stopOpacity: 0 }} />
              </linearGradient>
              <linearGradient id={`${id}-line`} gradientUnits="userSpaceOnUse" x1={LEFT} x2={right} y1={0} y2={0}>
                <stop offset="0" style={{ stopColor: stroke, stopOpacity: fadeIn ? 0 : 1 }} />
                <stop offset="1" style={{ stopColor: stroke, stopOpacity: 1 }} />
              </linearGradient>
              {/* Softens both ends of the fill, so it has no upright edges. */}
              <linearGradient id={`${id}-ends`} gradientUnits="userSpaceOnUse" x1={0} x2={width} y1={0} y2={0}>
                <stop offset="0" stopColor="#fff" stopOpacity={0} />
                <stop offset="0.12" stopColor="#fff" />
                <stop offset="0.8" stopColor="#fff" />
                <stop offset="1" stopColor="#fff" stopOpacity={0} />
              </linearGradient>
              <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={HEIGHT}>
                <rect width={width} height={HEIGHT} fill={`url(#${id}-ends)`} />
              </mask>
              <radialGradient id={`${id}-glow`}>
                <stop offset="0.2" style={{ stopColor: stroke, stopOpacity: 0.45 }} />
                <stop offset="1" style={{ stopColor: stroke, stopOpacity: 0 }} />
              </radialGradient>
            </defs>
            <path d={`${line}H${width}V${BASE}H${LEFT}Z`} fill={`url(#${id}-fill)`} mask={`url(#${id}-mask)`} />
            <path d={line} fill="none" stroke={`url(#${id}-line)`} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={right} cy={endY} r={GLOW} fill={`url(#${id}-glow)`} />
            <circle cx={right} cy={endY} r={5} style={{ fill: stroke }} />
            {px !== null && (
              <circle cx={px} cy={yAt(px)} r={5} strokeWidth={2} style={{ fill: "var(--ink)", stroke: "var(--surface)" }} />
            )}
            {flow && (
              <g className="text-xs" style={{ fill: "var(--ink-3)" }}>
                <text x={0} y={HEIGHT - 4}>
                  {timeFrom(start, now, zone)}
                </text>
                <text x={width} y={HEIGHT - 4} textAnchor="end">
                  {flow.end >= now ? "Now" : timeFrom(flow.end, now, zone)}
                </text>
              </g>
            )}
          </>
        )}
      </svg>
      {px !== null && width > 0 && (
        <Pill
          at={px / width}
          top={yAt(px) < 48 ? yAt(px) + 12 : yAt(px) - 12}
          below={yAt(px) < 48}
          amount={`${formatUnits(toRaw(valueAt(s, t)))} ${cashCode}`}
          time={flow ? timeFrom(t, now, zone) : "Now"}
        />
      )}
    </div>
  );
}

interface Bar {
  id: string;
  raw: bigint;
  t: number;
  tone: "strong" | "pale" | "critical";
}

const BAR_FILL: Record<Bar["tone"], string> = {
  strong: "linear-gradient(to top, var(--cash), var(--cash-line))",
  pale: "color-mix(in srgb, var(--cash) 32%, var(--surface))",
  critical: "var(--critical)",
};

/** The next payouts, or the ones already paid when none are scheduled. */
function PayoutCard({
  payouts,
  soFar,
  shortId,
  now,
  zone,
  cashCode,
}: {
  payouts: Payout[];
  soFar: Flow | null;
  shortId: string | null;
  now: number;
  zone: string;
  cashCode: string;
}) {
  const ahead = payouts.length > 0;
  const all: Bar[] = ahead
    ? [...payouts]
        .sort((a, b) => a.due - b.due)
        .map((p, i) => ({ id: p.id, raw: BigInt(p.amount), t: p.due, tone: p.id === shortId ? "critical" : i === 0 ? "strong" : "pale" }))
    : (soFar?.payouts ?? []).map((p, i, list) => ({
        id: p.id,
        raw: toRaw(p.amount),
        t: p.t,
        tone: i === list.length - 1 ? "strong" : "pale",
      }));
  const main = ahead ? all[0] : all.at(-1);

  if (!main) {
    return (
      <Card title="Next payout" label="None scheduled" value="0.00">
        <div role="img" aria-label="No payouts scheduled" className="relative" style={{ height: HEIGHT }}>
          <div className="absolute inset-x-0 h-1 rounded-full" style={{ top: BASE - 4, background: BAR_FILL.pale }} />
        </div>
      </Card>
    );
  }

  const bars = ahead ? all.slice(0, BARS_SHOWN) : all.slice(-BARS_SHOWN);
  const total = plain(all.reduce((sum, b) => sum + b.raw, 0n));
  const hidden = all.length > bars.length ? ` Showing the ${ahead ? "next" : "last"} ${BARS_SHOWN}.` : "";
  return (
    <Card
      title={ahead ? "Next payout" : "Last payout"}
      label={`${ahead ? "Due" : "Paid"} ${timeFrom(main.t, now, zone)}`}
      value={formatUnits(main.raw)}
      foot={`${ahead ? count(all.length) : `${all.length} paid`}, ${total} in total.${hidden}`}
    >
      <Bars bars={bars} verb={ahead ? "due" : "paid"} now={now} zone={zone} cashCode={cashCode} />
    </Card>
  );
}

function Bars({ bars, verb, now, zone, cashCode }: { bars: Bar[]; verb: string; now: number; zone: string; cashCode: string }) {
  const [active, setActive] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const shown = bars.find((b) => b.id === active);
  /** Marks a bar as shown and notes where its middle falls across the graph. */
  const show = (id: string, el: HTMLElement) => {
    const bar = el.getBoundingClientRect();
    const graph = el.closest("[data-graph]")?.getBoundingClientRect();
    if (graph) setAt((bar.left + bar.width / 2 - graph.left) / graph.width);
    setActive(id);
  };
  const top = bars.reduce((max, b) => (b.raw > max ? b.raw : max), 1n);
  const tall = (b: Bar) => Math.max(8, (Number(b.raw) / Number(top)) * BAR_MAX);
  return (
    <div data-graph className="relative">
      <ul className="-mx-1 flex" style={{ height: HEIGHT }}>
        {bars.map((b) => {
          const time = timeFrom(b.t, now, zone);
          return (
            <li key={b.id} className="relative min-w-0 max-w-[48px] flex-1">
              <div
                role="img"
                tabIndex={0}
                aria-label={`Payout #${b.id}, ${formatUnits(b.raw)} ${cashCode}, ${verb} ${time}${b.tone === "critical" ? ", short of cash" : ""}`}
                className="flex h-full flex-col justify-end rounded-xl px-1"
                onPointerEnter={(e) => show(b.id, e.currentTarget)}
                onPointerLeave={() => setActive(null)}
                onFocus={(e) => show(b.id, e.currentTarget)}
                onBlur={() => setActive(null)}
              >
                <div className="rounded-xl" style={{ height: tall(b), background: BAR_FILL[b.tone] }} />
                <span className="mt-2 text-center text-xs leading-4 text-ink-3">#{b.id}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {shown && (
        <Pill
          at={at}
          top={Math.max(28, HEIGHT - 28 - tall(shown))}
          amount={`${formatUnits(shown.raw)} ${cashCode}`}
          time={timeFrom(shown.t, now, zone)}
        />
      )}
    </div>
  );
}
