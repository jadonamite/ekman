"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { curve, highest, valueAt, type Flow } from "@/lib/flow";
import { clockTime, dateTime, shortDate } from "@/lib/format";

const DATE_SECS = 86_400;
const PILL_HEIGHT = 28;
const PILL_GAP = 16;

const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brief = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function FlowCard({
  flow,
  zone,
  title,
  label,
  total,
  aside,
  note,
  numberedDays = false,
  daySecs,
}: {
  flow: Flow;
  zone: string;
  title: string;
  label: string;
  total: string;
  aside?: ReactNode;
  note?: string;
  /** Labels the time axis "Day 1, Day 2" for an example with no real dates. */
  numberedDays?: boolean;
  daySecs: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const [spoken, setSpoken] = useState("");
  const id = useId();

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  // A tap outside the plot closes the tooltip.
  const open = hover !== null;
  useEffect(() => {
    if (!open) return;
    const close = (e: globalThis.PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setHover(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const { start, end, now } = flow;
  const span = Math.max(1, end - start);
  const height = width < 560 ? 240 : 320;
  const left = 16;
  const right = width - 16;
  const top = 48;
  const floor = height - 32;

  const { x, cash, fund, cashPeak, fundPeak } = useMemo(() => {
    const peak = Math.max(highest(flow.cash), highest(flow.fund)) || 1;
    const x = (t: number) => left + ((t - start) / span) * (right - left);
    const y = (v: number) => floor - (v / peak) * (floor - top);
    return {
      x,
      cash: curve(flow.cash, x, y, left, right),
      fund: curve(flow.fund, x, y, left, right),
      cashPeak: y(highest(flow.cash)),
      fundPeak: y(highest(flow.fund)),
    };
  }, [flow, start, span, right, floor]);

  const marks = useMemo(
    () => flow.payouts.map((p) => ({ ...p, at: clamp(p.t, start, end) })).sort((a, b) => a.t - b.t),
    [flow.payouts, start, end]
  );
  const next = marks.find((p) => p.t >= now) ?? marks.at(-1);

  const dayNumber = (t: number) => Math.floor((Math.min(t, end - 1) - start) / daySecs) + 1;
  const whenLabel = (t: number) => (numberedDays ? `Day ${dayNumber(t)}, ${clockTime(t, zone)}` : dateTime(t, zone));

  /** Three to five time labels, each shown once. */
  const ticks = useMemo(() => {
    const count = width < 420 ? 3 : width < 720 ? 4 : 5;
    if (numberedDays) {
      const days = Math.max(1, Math.ceil(span / daySecs));
      const step = Math.ceil(days / count);
      return Array.from({ length: Math.ceil(days / step) }, (_, i) => ({
        t: start + i * step * daySecs,
        text: `Day ${i * step + 1}`,
      }));
    }
    // Clock times alone repeat once the period passes 24 hours, so longer periods show dates.
    const clock = daySecs < DATE_SECS && span <= DATE_SECS;
    return Array.from({ length: count }, (_, i) => {
      const t = start + (span * i) / (count - 1);
      return { t, text: clock ? clockTime(t, zone) : shortDate(t, zone) };
    }).filter((tick, i, all) => i === 0 || tick.text !== all[i - 1].text);
  }, [width, numberedDays, span, daySecs, start, zone]);

  /** Places the pill just above the cash line, or above both lines when the fund is in the way. */
  const pill = (() => {
    if (!next) return null;
    const text = next.missing > 0 ? `#${next.id} short ${brief(next.missing)}` : `#${next.id} ${brief(next.amount)}`;
    const w = Math.min(width, text.length * 7.5 + 24);
    const px = clamp(x(next.at) - w / 2, 0, width - w);
    const under = Array.from({ length: Math.ceil(w / 4) + 1 }, (_, i) => clamp(px + i * 4, left, right));
    const cashTop = Math.min(...under.map(cash.yAt));
    const fundTops = under.map(fund.yAt);
    const near = cashTop - PILL_GAP - PILL_HEIGHT;
    const blocked = fundTops.some((v) => v > near - 8 && v < near + PILL_HEIGHT + 8);
    const py = blocked ? Math.min(cashTop, ...fundTops) - PILL_GAP - PILL_HEIGHT : near;
    return { text, w, px, py, short: next.missing > 0 };
  })();

  const read = (t: number) => ({
    cash: valueAt(flow.cash, t),
    fund: valueAt(flow.fund, t),
    payouts: marks.filter((p) => p.at === t),
  });

  function track(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = clamp(((e.clientX - rect.left) / rect.width) * width, left, right);
    // Close to a payout, the reading locks onto its exact time.
    let nearest: number | null = null;
    for (const p of marks) {
      const gap = Math.abs(x(p.at) - px);
      if (gap <= 12 && (nearest === null || gap < Math.abs(x(nearest) - px))) nearest = p.at;
    }
    setSpoken("");
    setHover(nearest ?? start + ((px - left) / (right - left)) * span);
  }

  function step(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "Escape") {
      setHover(null);
      setSpoken("");
      return;
    }
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const times = [...new Set(marks.map((p) => p.at))];
    if (times.length === 0) return;
    const to =
      hover === null
        ? next!.at
        : e.key === "ArrowRight"
          ? times.find((t) => t > hover) ?? times[times.length - 1]
          : times.findLast((t) => t < hover) ?? times[0];
    const r = read(to);
    setHover(to);
    setSpoken(
      `${whenLabel(to)}. ${r.payouts
        .map((p) => `Payout ${p.id}, ${money(p.amount)}${p.missing > 0 ? `, short ${money(p.missing)}` : ""}.`)
        .join(" ")} Cash ${money(r.cash)}. Fund shares ${money(r.fund)}.`
    );
  }

  const at = hover === null ? null : { t: clamp(hover, start, end), ...read(clamp(hover, start, end)) };
  const hoverX = at ? x(at.t) : 0;
  const tipWidth = Math.min(224, width);
  const tipLeft =
    hoverX + 16 + tipWidth <= width
      ? hoverX + 16
      : hoverX - 16 - tipWidth >= 0
        ? hoverX - 16 - tipWidth
        : clamp(hoverX - tipWidth / 2, 0, width - tipWidth);

  const summary =
    `${title}. ${label}: ${total}. ` +
    `Cash goes from ${money(valueAt(flow.cash, start))} to ${money(valueAt(flow.cash, end))}, ` +
    `fund shares from ${money(valueAt(flow.fund, start))} to ${money(valueAt(flow.fund, end))}. ` +
    marks
      .map((p) => `Payout ${p.id}: ${money(p.amount)}${p.missing > 0 ? `, short ${money(p.missing)}` : ""}.`)
      .join(" ");

  const totalSize = width < 360 ? "text-[2rem] leading-none" : width < 560 ? "text-display-sm" : "text-display";
  const showNow = now >= start && now <= end;

  return (
    <figure className="graph-card min-w-0 p-4 sm:p-6" aria-labelledby={`${id}-title`}>
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id={`${id}-title`} className="text-base font-semibold text-ink">
          {title}
        </h3>
        {aside}
      </div>
      <p className="mt-4 text-sm text-ink-3">{label}</p>
      <p className={`tnum mt-1 break-words font-sans font-semibold text-ink ${totalSize}`} style={{ letterSpacing: "-0.04em" }}>
        {total}
      </p>

      <div ref={box} className="relative mt-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full touch-pan-y select-none rounded-xl"
          role="img"
          aria-label={summary}
          tabIndex={0}
          onPointerMove={track}
          onPointerDown={track}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          onPointerCancel={() => setHover(null)}
          onKeyDown={step}
          onBlur={() => {
            setHover(null);
            setSpoken("");
          }}
          fontFamily="var(--font-sans), system-ui, sans-serif"
          fontSize="12"
        >
          <defs>
            <Fade id={`${id}-fund`} colour="var(--shares)" top={fundPeak} floor={floor} />
            <Fade id={`${id}-cash`} colour="var(--cash)" top={cashPeak} floor={floor} />
          </defs>

          <path d={`${fund.line}L${right},${floor}L${left},${floor}Z`} fill={`url(#${id}-fund)`} />
          <path d={`${cash.line}L${right},${floor}L${left},${floor}Z`} fill={`url(#${id}-cash)`} />
          <path d={fund.line} fill="none" stroke="var(--fund-line)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d={cash.line} fill="none" stroke="var(--cash-line)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />

          {ticks.map(({ t, text }) => {
            const px = x(t);
            return (
              <text
                key={t}
                x={px}
                y={height - 4}
                textAnchor={px < 40 ? "start" : px > width - 40 ? "end" : "middle"}
                fill="var(--ink-3)"
              >
                {text}
              </text>
            );
          })}

          {showNow && (
            <>
              <Glow cx={x(now)} cy={fund.yAt(x(now))} colour="var(--fund-line)" />
              <Glow cx={x(now)} cy={cash.yAt(x(now))} colour="var(--cash-line)" />
            </>
          )}

          {marks.map((p) => (
            <Dot
              key={p.id}
              cx={x(p.at)}
              cy={cash.yAt(x(p.at))}
              colour={p.missing > 0 ? "var(--critical)" : "var(--cash-line)"}
            />
          ))}

          {pill && !at && (
            <g pointerEvents="none">
              <rect
                x={pill.px}
                y={pill.py}
                width={pill.w}
                height={PILL_HEIGHT}
                rx={PILL_HEIGHT / 2}
                fill={pill.short ? "var(--critical)" : "var(--ink)"}
              />
              <text x={pill.px + pill.w / 2} y={pill.py + 18} textAnchor="middle" fill="var(--surface)" fontWeight="600">
                {pill.text}
              </text>
            </g>
          )}

          {at && (
            <g pointerEvents="none">
              <line x1={hoverX} x2={hoverX} y1={0} y2={floor} stroke="var(--edge)" />
              <Dot cx={hoverX} cy={fund.yAt(hoverX)} colour="var(--fund-line)" />
              <Dot
                cx={hoverX}
                cy={cash.yAt(hoverX)}
                colour={at.payouts.some((p) => p.missing > 0) ? "var(--critical)" : "var(--cash-line)"}
              />
            </g>
          )}
        </svg>

        {at && (
          <div
            aria-hidden="true"
            className="tnum pointer-events-none absolute top-0 rounded-3xl bg-ink px-4 py-3 text-xs text-surface"
            style={{ left: tipLeft, width: tipWidth }}
          >
            <p>{whenLabel(at.t)}</p>
            <Row name="Cash" value={money(at.cash)} colour="var(--cash)" />
            <Row name="Fund shares" value={money(at.fund)} colour="var(--shares)" />
            {at.payouts.map((p) => (
              <div key={p.id}>
                <Row name={`Payout #${p.id}`} value={money(p.amount)} colour="var(--surface)" />
                {p.missing > 0 && <Row name="Short" value={money(p.missing)} colour="var(--critical)" />}
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {spoken}
      </p>

      <figcaption className="mt-4">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2">
          <Key swatch={<span className="h-1 w-4 rounded-full" style={{ background: "var(--cash-line)" }} />}>Cash</Key>
          <Key swatch={<span className="h-1 w-4 rounded-full" style={{ background: "var(--fund-line)" }} />}>Fund shares</Key>
          <Key swatch={<span className="h-2 w-2 rounded-full" style={{ background: "var(--cash-line)" }} />}>Payout</Key>
        </div>
        {note && <p className="mt-3 text-sm text-ink-3">{note}</p>}
      </figcaption>
    </figure>
  );
}

/** A vertical fill that reaches zero above the bottom of the plot. */
function Fade({ id, colour, top, floor }: { id: string; colour: string; top: number; floor: number }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={floor}>
      <stop offset="0" stopColor={colour} stopOpacity="0.45" />
      <stop offset="0.9" stopColor={colour} stopOpacity="0" />
    </linearGradient>
  );
}

function Dot({ cx, cy, colour }: { cx: number; cy: number; colour: string }) {
  return <circle cx={cx} cy={cy} r="6" fill={colour} stroke="var(--surface)" strokeWidth="3" />;
}

function Glow({ cx, cy, colour }: { cx: number; cy: number; colour: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="14" fill={colour} fillOpacity="0.12" />
      <circle cx={cx} cy={cy} r="10" fill={colour} fillOpacity="0.2" />
      <circle cx={cx} cy={cy} r="6" fill={colour} />
    </g>
  );
}

function Row({ name, value, colour }: { name: string; value: string; colour: string }) {
  return (
    <p className="mt-1 flex items-center gap-2">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colour }} />
      <span>{name}</span>
      <span className="ml-auto font-semibold">{value}</span>
    </p>
  );
}

function Key({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      {swatch}
      {children}
    </span>
  );
}
