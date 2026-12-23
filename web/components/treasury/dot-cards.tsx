"use client";

import { useEffect, useMemo, useState } from "react";
import { DotCard } from "@/components/dots/dot-card";
import { DotField } from "@/components/dots/dot-field";
import { buckets, dotsFor, dotValue, GLYPH_ROWS, textDots, type Dot } from "@/lib/dots";
import { highest, type Flow } from "@/lib/flow";
import { clockTime, formatUnits, timeFrom } from "@/lib/format";
import type { Calendar, Overview, Payout } from "@/lib/types";

const units = (raw: string | bigint) => Number(BigInt(raw)) / 10_000_000;
const money = (v: number) => Math.floor(v).toLocaleString("en-US");

function DotText({ text, minCols, label, className }: { text: string; minCols: number; label: string; className?: string }) {
  const { cols, dots } = useMemo(() => textDots(text, "ink", minCols), [text, minCols]);
  return <DotField cols={cols} rows={GLYPH_ROWS} dots={dots} label={label} className={className} />;
}

export function CashCard({ overview, soFar, code }: { overview: Overview; soFar: Flow | null; code: string }) {
  const { plan } = overview;
  const cash = units(plan.cash);
  const past = useMemo(() => {
    const cols = 40;
    const rows = 7;
    const dots: Dot[] = Array<Dot>(cols * rows).fill(null);
    const list = soFar ? buckets(soFar, cols) : Array.from({ length: cols }, () => ({ cash }));
    const top = Math.max(soFar ? highest(soFar.cash) : cash, 1);
    list.forEach((b, c) => {
      for (let i = 0; i < Math.min(rows, dotsFor(b.cash, top / rows)); i++) dots[(rows - 1 - i) * cols + c] = "cash";
    });
    return { cols, rows, dots };
  }, [soFar, cash]);
  return (
    <DotCard title="Cash" sub="On hand now" left={`Keeps back ${formatUnits(plan.reserve)}`} right={`${formatUnits(plan.cash)} ${code}`}>
      <DotText text={money(cash)} minCols={35} label={`${formatUnits(plan.cash)} ${code} in cash`} />
      <DotField {...past} motion="fall" label="Cash on hand since the first move" />
    </DotCard>
  );
}

const PILE_COLS = 7;
const PILE_ROWS = 13;
const GAP = 3;

/** Where the money is. Dots drop into a pile when money arrives there. */
export function PilesCard({ overview, code }: { overview: Overview; code: string }) {
  const { plan } = overview;
  const toCash = units(plan.pendingCashIn);
  const toFund = units(plan.pendingSubscriptions);
  const piles = [
    { name: "Cash", parts: [["cash", units(plan.cash)]] as [string, number][] },
    { name: plan.frozen ? "Frozen" : "Fund", parts: [[plan.frozen ? "critical" : "shares", units(plan.shareValue)]] as [string, number][] },
    { name: "Moving", parts: [["cash/0.55", toCash], ["shares/0.55", toFund]] as [string, number][] },
  ];
  const amounts = piles.map((p) => p.parts.reduce((sum, [, v]) => sum + v, 0));
  const per = dotValue(Math.max(...amounts, 1), PILE_COLS * PILE_ROWS - 1);
  const cols = PILE_COLS * 3 + GAP * 2;
  const key = JSON.stringify([piles, per]);
  const dots = useMemo(() => {
    const out: Dot[] = Array<Dot>(cols * PILE_ROWS).fill(undefined);
    piles.forEach((pile, p) => {
      const tones = pile.parts.flatMap(([tone, v]) => Array<string>(dotsFor(v, per)).fill(tone));
      for (let i = 0; i < PILE_COLS * PILE_ROWS; i++) {
        const row = PILE_ROWS - 1 - Math.floor(i / PILE_COLS);
        out[row * cols + p * (PILE_COLS + GAP) + (i % PILE_COLS)] = tones[i] ?? null;
      }
    });
    return out;
    // `key` holds every value the piles are made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <DotCard
      title="Where the money is"
      sub={`1 dot is ${money(per)} ${code}`}
      left="Total"
      right={`${money(amounts.reduce((a, b) => a + b, 0))} ${code}`}
    >
      <div>
        <DotField
          cols={cols}
          rows={PILE_ROWS}
          dots={dots}
          motion="fall"
          label={piles.map((p, i) => `${p.name} ${money(amounts[i])}`).join(", ")}
        />
        <div className="mt-3 grid text-center text-sm text-ink-3" style={{ gridTemplateColumns: `${PILE_COLS}fr ${GAP}fr ${PILE_COLS}fr ${GAP}fr ${PILE_COLS}fr` }}>
          {piles.map((p, i) => (
            <span key={p.name} style={{ gridColumn: i * 2 + 1 }}>
              {p.name}
              <span className="block text-xs text-ink tnum">{money(amounts[i])}</span>
            </span>
          ))}
        </div>
      </div>
    </DotCard>
  );
}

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

const DAYS = 7;
const PAY_ROWS = 12;

/** Payouts in each of seven fund days: some behind, today, and the days ahead. */
export function PayoutsCard({
  overview,
  soFar,
  payouts,
  read,
  zone,
  code,
}: {
  overview: Overview;
  soFar: Flow | null;
  payouts: Payout[];
  read: number;
  zone: string;
  code: string;
}) {
  const { calendar, plan } = overview;
  const dayOf = (t: number) => Math.floor((t - calendar.epoch) / calendar.daySecs);
  const today = dayOf(read);
  const paid = (soFar?.payouts ?? []).map((p) => ({ day: dayOf(p.t), amount: p.amount, tone: "ink/0.75" }));
  const ahead = payouts.map((p) => ({
    day: Math.max(today, dayOf(p.due)),
    amount: units(p.amount),
    tone: p.id === plan.shortPayout ? "critical" : "cash",
  }));
  const next = Math.min(...ahead.map((p) => p.day));
  const lastPaid = Math.max(...paid.map((p) => p.day));
  // Keep something in view: the next payout, or the last ones paid.
  const first = ahead.length ? Math.max(today - 2, next - DAYS + 1) : paid.length ? Math.min(today - 2, lastPaid - DAYS + 1) : today - 2;
  const days = Array.from({ length: DAYS }, (_, i) => {
    const mine = [...paid, ...ahead].filter((p) => p.day === first + i);
    return {
      day: first + i,
      amount: mine.reduce((sum, p) => sum + p.amount, 0),
      tone: mine.find((p) => p.tone === "critical")?.tone ?? mine.at(-1)?.tone ?? "ink",
    };
  });
  const top = Math.max(...days.map((d) => d.amount), 1);
  const key = JSON.stringify(days);
  const cols = DAYS * 3;
  const dots = useMemo(() => {
    const out: Dot[] = Array<Dot>(cols * PAY_ROWS).fill(undefined);
    days.forEach((d, i) => {
      const count = Math.min(PAY_ROWS, dotsFor(d.amount, top / PAY_ROWS));
      for (let r = 0; r < PAY_ROWS; r++) out[(PAY_ROWS - 1 - r) * cols + i * 3 + 1] = r < count ? d.tone : null;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const count = ahead.length || paid.length;
  const sum = (ahead.length ? ahead : paid).reduce((total, p) => total + p.amount, 0);
  const short = calendar.daySecs < 86_400;
  return (
    <DotCard
      title="Payouts"
      sub={ahead.length ? "Scheduled" : paid.length ? "Paid so far" : "None scheduled"}
      left={ahead.length ? `Next ${timeFrom(Math.min(...payouts.map((p) => p.due)), read, zone)}` : "By fund day"}
      right={`${money(sum)} ${code}`}
    >
      <div className="w-1/3">
        <DotText text={String(count)} minCols={11} label={`${count} payouts`} />
      </div>
      <div>
        <DotField cols={cols} rows={PAY_ROWS} dots={dots} motion="fall" label={days.map((d) => `Fund day ${d.day}: ${money(d.amount)}`).join(", ")} />
        <div className="mt-3 grid grid-cols-7 text-center text-xs text-ink-3 tnum">
          {days.map((d) => (
            <span key={d.day} className={d.day === today ? "font-medium text-cash" : ""}>
              {short
                ? clockTime(calendar.epoch + d.day * calendar.daySecs, zone).replace(/ [AP]M/, "")
                : new Intl.DateTimeFormat("en-US", { weekday: "narrow", timeZone: zone }).format((calendar.epoch + d.day * calendar.daySecs) * 1000)}
            </span>
          ))}
        </div>
      </div>
    </DotCard>
  );
}
