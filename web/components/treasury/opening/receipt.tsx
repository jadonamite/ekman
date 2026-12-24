"use client";

import { Check } from "@phosphor-icons/react/dist/ssr/Check";
import { Seal } from "@phosphor-icons/react/dist/ssr/Seal";
import { X } from "@phosphor-icons/react/dist/ssr/X";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { StellarMark } from "@/components/site/stellar-mark";
import type { Why } from "@/lib/failure";
import { dateTime, shortAddress, txUrl, zoneName } from "@/lib/format";
import type { Opened, Owner } from "@/lib/owner";
import { Barcode } from "./barcode";

const AMOUNT = 250_000;
const COUNT_MS = 900;
/** The paper is out of the slot by now. */
const PRINTED_MS = 1_300;
const COPIED_MS = 1_600;
const TEAR_MS = 480;
/** Dragged this far, the strip comes off. */
const TEAR_PX = 56;
const MAX_TILT = 4;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Tone = "good" | "bad" | "unsure";

/** What happened, at a glance: a green tick, a red cross or an amber question mark. */
function Badge({ tone }: { tone: Tone }) {
  const Mark = tone === "good" ? Check : X;
  return (
    <span className="receipt-badge" data-tone={tone} aria-hidden="true">
      <Seal size={64} weight="fill" className="receipt-seal" />
      {tone === "unsure" ? <b className="receipt-mark text-xl">?</b> : <Mark size={24} weight="bold" className="receipt-mark" />}
      {tone === "good" && [0, 1, 2, 3].map((i) => <i key={i} className="receipt-spark" />)}
    </span>
  );
}

/** Paper that feeds out of the slot and leans a little towards the pointer. */
function Paper({ children }: { children: ReactNode }) {
  const paper = useRef<HTMLDivElement>(null);

  function lean(e: PointerEvent) {
    const el = paper.current;
    if (!el || e.pointerType !== "mouse" || still()) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty("--lean-y", `${((e.clientX - box.left) / box.width - 0.5) * 2 * MAX_TILT}deg`);
    el.style.setProperty("--lean-x", `${(0.5 - (e.clientY - box.top) / box.height) * 2 * MAX_TILT}deg`);
  }

  function rest() {
    paper.current?.style.removeProperty("--lean-x");
    paper.current?.style.removeProperty("--lean-y");
  }

  return (
    <div className="receipt-printer">
      <div className="receipt-slot" aria-hidden="true" />
      <div className="receipt-feed">
        <div className="receipt-paper act-light" ref={paper} onPointerMove={lean} onPointerLeave={rest}>
          {children}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, right }: { label: string; children: ReactNode; right?: boolean }) {
  return (
    <div className={right ? "text-right" : ""}>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="flex min-h-6 items-center text-sm font-medium tnum">{children}</dd>
    </div>
  );
}

/** Counts up to the opening balance once the paper is out. */
function useCount(target: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (still()) return setValue(target);
    let frame = 0;
    const start = performance.now() + PRINTED_MS;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function CopyAddress({ address }: { address: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), COPIED_MS);
    return () => clearTimeout(timer);
  }, [said]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setSaid("Copied");
    } catch {
      setSaid("Not copied");
    }
  }

  return (
    <span className="relative inline-flex items-center gap-2">
      <button type="button" onClick={copy} aria-label={`Copy the treasury address ${address}`} className="receipt-copy font-mono">
        {shortAddress(address, 5)}
      </button>
      <span role="status" className="receipt-copied" data-on={said ? "" : undefined}>
        {said}
      </span>
    </span>
  );
}

/** A barcode with its text split under the two ends, at the dash if it has one. */
function Code({ text }: { text: string }) {
  const dash = text.indexOf("-");
  const half = dash < 0 ? Math.ceil(text.length / 2) : dash;
  return (
    <>
      <span className="receipt-bars">
        <Barcode text={text} />
      </span>
      <span className="mt-1 flex justify-between px-4 font-mono text-xs tracking-[0.2em]" aria-hidden="true">
        <span>{text.slice(0, half)}</span>
        <span>{text.slice(half).replace("-", "")}</span>
      </span>
    </>
  );
}

/** The strip with the barcode. Pulling it off, clicking it or pressing Enter opens the treasury. */
function Strip({ address, onTorn }: { address: string; onTorn: () => void }) {
  const strip = useRef<HTMLButtonElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const torn = useRef(false);
  const code = `${address.slice(0, 4)}${address.slice(-4)}`;

  function tear() {
    if (torn.current) return;
    torn.current = true;
    const el = strip.current;
    if (!el || still()) return onTorn();
    const now = getComputedStyle(el).transform;
    el.animate(
      [
        { transform: now === "none" ? "rotate(0deg)" : now },
        { transform: "translate(4px, 12px) rotate(7deg)", offset: 0.4 },
        { transform: "translate(-8px, 88px) rotate(-5deg)", opacity: 0 },
      ],
      { duration: TEAR_MS, easing: "cubic-bezier(0.4, 0, 0.7, 1)", fill: "forwards" },
    ).finished.then(onTorn, onTorn);
  }

  function pull(e: PointerEvent) {
    const el = strip.current;
    if (!el || !from.current || torn.current) return;
    const x = e.clientX - from.current.x;
    const y = Math.max(0, e.clientY - from.current.y);
    el.style.transform = `translate(${x * 0.4}px, ${y * 0.6}px) rotate(${Math.max(-10, Math.min(10, x * 0.06 + y * 0.08))}deg)`;
    if (Math.hypot(x, y) > TEAR_PX) tear();
  }

  function release() {
    from.current = null;
    if (!torn.current) strip.current?.style.removeProperty("transform");
  }

  return (
    <button
      ref={strip}
      type="button"
      className="receipt-strip paper"
      aria-label="Tear off the strip to open your treasury"
      onClick={tear}
      onPointerDown={(e) => {
        from.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={pull}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <Code text={code} />
    </button>
  );
}

function When({ at }: { at: number }) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      {dateTime(at, zone)} {zoneName(at, zone)}
    </>
  );
}

/** A tinted panel with Stellar's symbol, for what stands on the network. */
function StellarCard({ title, detail }: { title: string; detail: ReactNode }) {
  return (
    <div className="receipt-card">
      <StellarMark className="h-6 w-7 shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-ink-2">{detail}</p>
      </div>
    </div>
  );
}

function OwnerCard({ owner }: { owner: Owner }) {
  return <StellarCard title={owner.secret ? "Test key" : "Varial"} detail={<span className="font-mono">{shortAddress(owner.address, 5)}</span>} />;
}

export function OpenedReceipt({ opened, onTorn }: { opened: Opened; onTorn: () => void }) {
  const amount = useCount(AMOUNT);
  return (
    <Paper>
      <div className="receipt-head paper">
        <Badge tone="good" />
        <h2 id="receipt-title" className="mt-3 text-xl font-semibold tracking-tight">
          Treasury opened
        </h2>
        <p className="mt-1 text-sm text-ink-2">You own it on Stellar testnet.</p>
      </div>
      <div className="receipt-body paper">
        <dl className="receipt-fields">
          <div className="flex justify-between gap-4">
            <Field label="Treasury">
              <CopyAddress address={opened.treasury} />
            </Field>
            <Field label="Test USDC" right>
              <span className="sr-only">{AMOUNT.toLocaleString("en-US")}</span>
              <span aria-hidden="true" className="ml-auto">
                {amount.toLocaleString("en-US")}
              </span>
            </Field>
          </div>
          <Field label="Opened">
            <When at={opened.at} />
          </Field>
        </dl>
        <OwnerCard owner={opened} />
      </div>
      <Strip address={opened.treasury} onTorn={onTorn} />
    </Paper>
  );
}

type Fields = [label: string, value: string][];

/** A receipt for anything after the opening. The details sit in two columns, above the barcode. */
function PlainReceipt({ tone, title, note, fields, card, code }: { tone: Tone; title: string; note: string; fields: [string, ReactNode][]; card: ReactNode; code: string }) {
  return (
    <Paper>
      <div className="receipt-head paper">
        <Badge tone={tone} />
        <h2 id="receipt-title" className="mt-3 text-xl font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-balance text-sm text-ink-2">{note}</p>
      </div>
      <div className="receipt-body paper">
        <dl className="receipt-fields grid-cols-2">
          {fields.map(([label, value], i) => (
            <Field key={label} label={label} right={i % 2 === 1}>
              {value}
            </Field>
          ))}
        </dl>
        {card}
      </div>
      <div className="receipt-strip receipt-strip-still paper">
        <Code text={code} />
      </div>
    </Paper>
  );
}

export function DoneReceipt({ title, note, fields, hash, at, owner }: { title: string; note: string; fields: Fields; hash: string; at: number; owner: Owner | null }) {
  const link = (
    <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="receipt-copy font-mono" aria-label="See the transaction on stellar.expert">
      {shortAddress(hash, 4)}
    </a>
  );
  return (
    <PlainReceipt
      tone="good"
      title={title}
      note={note}
      fields={[...fields, ["Time", <When key="at" at={at} />], ["Transaction", link]]}
      card={owner && <OwnerCard owner={owner} />}
      code={`${hash.slice(0, 4)}${hash.slice(-4)}`.toUpperCase()}
    />
  );
}

/** The barcode of a failure holds its reason and time, to quote when asking for help. */
export function FailedReceipt({ why, title, reason, fields, outcome, at }: { why: Why; title: string; reason: string; fields: Fields; outcome: string; at: number }) {
  const unsure = why === "unknown";
  const time = new Date(at * 1000).toTimeString().slice(0, 5).replace(":", "");
  return (
    <PlainReceipt
      tone={unsure ? "unsure" : "bad"}
      title={title}
      note={reason}
      fields={[...fields, ["Time", <When key="at" at={at} />]]}
      card={<StellarCard title="On Stellar" detail={outcome} />}
      code={`${why.toUpperCase()}-${time}`}
    />
  );
}
