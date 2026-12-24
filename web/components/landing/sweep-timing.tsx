"use client";

import { useState } from "react";
import { SelectMenu, type MenuOption } from "@/components/kit/SelectMenu";

const DAYS = ["Mon", "Tue", "Wed", "Thu"];
const CUTOFF = 15;
const at = (day: number, hour: number) => ((day * 24 + hour) / (DAYS.length * 24)) * 100;

type Holding = "cash" | "transit" | "shares";

interface Scenario {
  title: string;
  body: string;
  order: number;
  spans: { holding: Holding; to: number }[];
  payout?: number;
  facts: [string, string][];
}

const SCENARIOS: Record<string, Scenario> = {
  before: {
    title: "An order at 2:15 PM on Monday makes Monday's cut-off.",
    body: "The fund processes the order on Monday. Shares arrive at the start of Tuesday, and the earliest they can be cash again is the start of Wednesday. Payouts due before then stay in cash.",
    order: at(0, 14.25),
    spans: [
      { holding: "cash", to: at(0, 14.25) },
      { holding: "transit", to: at(1, 0) },
      { holding: "shares", to: at(1, 14) },
      { holding: "transit", to: at(2, 0) },
      { holding: "cash", to: 100 },
    ],
    facts: [
      ["Order processed", "Monday"],
      ["Shares arrive", "Tuesday, 12:00 AM"],
      ["Cash available again", "Wednesday, 12:00 AM"],
    ],
  },
  after: {
    title: "An order at 4:10 PM on Monday waits until Tuesday.",
    body: "The order misses Monday's cut-off, so processing starts on Tuesday instead. Ekman accounts for the extra day and keeps more cash available for payouts.",
    order: at(0, 16.17),
    spans: [
      { holding: "cash", to: at(0, 16.17) },
      { holding: "transit", to: at(2, 0) },
      { holding: "shares", to: at(2, 14) },
      { holding: "transit", to: at(3, 0) },
      { holding: "cash", to: 100 },
    ],
    facts: [
      ["Order processed", "Tuesday"],
      ["Shares arrive", "Wednesday, 12:00 AM"],
      ["Cash available again", "Thursday, 12:00 AM"],
    ],
  },
  redeem: {
    title: "A payout on Wednesday needs Tuesday's cut-off.",
    body: "To have the money ready for Wednesday's payout, Ekman needs to redeem the shares before Tuesday's cut-off. An order placed after 3:00 PM would miss that window, and the cash would arrive a day too late.",
    order: at(1, 14),
    payout: at(2, 11),
    spans: [
      { holding: "shares", to: at(1, 14) },
      { holding: "transit", to: at(2, 0) },
      { holding: "cash", to: at(2, 11) },
    ],
    facts: [
      ["Order processed", "Tuesday"],
      ["Cash arrives", "Wednesday, 12:00 AM"],
      ["Payout sent", "Wednesday, 11:00 AM"],
    ],
  },
};

const OPTIONS: MenuOption[] = [
  { value: "before", label: "Before the cut-off" },
  { value: "after", label: "After the cut-off" },
  { value: "redeem", label: "Ahead of a payout" },
];

const FILL: Record<Holding, string> = { cash: "bg-cash", transit: "in-transit", shares: "bg-shares" };

export function SweepTiming() {
  const [picked, setPicked] = useState("before");
  const s = SCENARIOS[picked];

  return (
    <div className="mt-12 rounded-xl border border-rule bg-surface p-4 sm:p-8">
      <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
        <div aria-live="polite" className="md:min-h-[108px]">
          <h3 className="text-xl font-semibold tracking-tight">{s.title}</h3>
          <p className="mt-2 max-w-prose text-base leading-relaxed text-ink-2">{s.body}</p>
        </div>
        <div className="w-full shrink-0 md:w-56">
          <SelectMenu value={picked} onChange={setPicked} options={OPTIONS} label="When the order goes out" />
        </div>
      </div>

      <div className="mt-8" aria-hidden>
        <div className="grid grid-cols-4 font-mono text-xs text-ink-3">
          {DAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="relative mt-3 h-24 border-b border-edge">
          {DAYS.map((d, i) => (
            <span key={d} className="absolute inset-y-0 w-px bg-rule" style={{ left: `${at(i, 0)}%` }} />
          ))}
          {s.spans.map((span, i) => {
            const from = i === 0 ? 0 : s.spans[i - 1].to;
            return (
              <span
                key={i}
                className={`absolute top-6 h-12 transition-[left,width] duration-300 ease-out ${FILL[span.holding]}`}
                style={{ left: `${from}%`, width: `${span.to - from}%` }}
              />
            );
          })}
          {DAYS.map((d, i) => (
            <span key={d} className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${at(i, CUTOFF)}%` }} />
          ))}
          <span
            className="absolute top-12 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-plane bg-ink transition-[left] duration-300 ease-out"
            style={{ left: `${s.order}%` }}
          />
          {s.payout !== undefined && (
            <span
              className="absolute top-12 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-plane bg-cash"
              style={{ left: `${s.payout}%` }}
            />
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2">
          <Key swatch="h-3 w-4 bg-cash">Cash</Key>
          <Key swatch="in-transit h-3 w-4">In an order</Key>
          <Key swatch="h-3 w-4 bg-shares">Fund shares</Key>
          <Key swatch="h-4 w-0.5 bg-ink">3:00 PM cut-off</Key>
          <Key swatch="h-3 w-3 rounded-full bg-ink">Order sent</Key>
          {s.payout !== undefined && <Key swatch="h-3 w-3 rounded-full bg-cash">Payout sent</Key>}
        </div>
      </div>

      <dl className="mt-8 grid gap-4 border-t border-rule pt-6 sm:grid-cols-3">
        {s.facts.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 sm:block">
            <dt className="text-sm text-ink-3">{label}</dt>
            <dd className="font-mono text-sm sm:mt-1 sm:text-base">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Key({ swatch, children }: { swatch: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={swatch} />
      {children}
    </span>
  );
}
