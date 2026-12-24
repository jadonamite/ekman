"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { DotField } from "@/components/dots/dot-field";
import type { Dot } from "@/lib/dots";
import { dateTime, shortAddress, txUrl, zoneName } from "@/lib/format";
import type { Opened } from "@/lib/owner";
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

const TICK = ["0000001", "0000010", "1000100", "0101000", "0010000"];
const CROSS = ["10001", "01010", "00100", "01010", "10001"];

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Stamp({ art, tone }: { art: string[]; tone: string }) {
  const dots: Dot[] = art.flatMap((row) => [...row].map((on) => (on === "1" ? tone : undefined)));
  return (
    <span className="receipt-stamp" aria-hidden="true">
      <span className="block w-6">
        <DotField cols={art[0].length} rows={art.length} dots={dots} />
      </span>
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
      className="receipt-strip"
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
      <span className="receipt-bars">
        <Barcode text={code} />
      </span>
      <span className="mt-1 flex justify-between px-4 font-mono text-xs tracking-[0.2em]" aria-hidden="true">
        <span>{code.slice(0, 4)}</span>
        <span>{code.slice(4)}</span>
      </span>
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

function OwnerCard({ kind, address }: { kind: "guest" | "wallet"; address: string }) {
  return (
    <div className="mt-4 rounded-xl bg-surface-raised px-4 py-3 text-left">
      <p className="text-xs text-ink-2">Owner</p>
      <p className="flex items-baseline justify-between gap-4">
        <span className="whitespace-nowrap text-sm font-medium leading-6">{kind === "wallet" ? "Varial" : "Test key"}</span>
        <span className="font-mono text-xs">{shortAddress(address, 5)}</span>
      </p>
    </div>
  );
}

export function OpenedReceipt({ opened, onTorn }: { opened: Opened; onTorn: () => void }) {
  const amount = useCount(AMOUNT);
  return (
    <Paper>
      <div className="receipt-body">
        <Stamp art={TICK} tone="ink" />
        <h2 id="receipt-title" className="mt-3 text-xl font-semibold tracking-tight">
          Treasury opened
        </h2>
        <p className="mt-1 text-sm text-ink-2">You own it, on Stellar testnet.</p>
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
        <OwnerCard kind={opened.secret ? "guest" : "wallet"} address={opened.address} />
      </div>
      <Strip address={opened.treasury} onTorn={onTorn} />
    </Paper>
  );
}

/** A receipt without the tear-off strip: what happened, then the details. */
function PlainReceipt({ art, title, note, children }: { art: string[]; title: string; note: string; children: ReactNode }) {
  return (
    <Paper>
      <div className="receipt-body receipt-body-last">
        <Stamp art={art} tone="ink" />
        <h2 id="receipt-title" className="mt-3 text-xl font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-balance text-sm text-ink-2">{note}</p>
        <dl className="receipt-fields">{children}</dl>
      </div>
    </Paper>
  );
}

type Fields = [label: string, value: string][];

const List = ({ fields }: { fields: Fields }) =>
  fields.map(([label, value]) => (
    <Field key={label} label={label}>
      {value}
    </Field>
  ));

export function DoneReceipt({ title, note, fields, hash, at }: { title: string; note: string; fields: Fields; hash: string; at: number }) {
  return (
    <PlainReceipt art={TICK} title={title} note={note}>
      <List fields={fields} />
      <Field label="Time">
        <When at={at} />
      </Field>
      <Field label="Transaction">
        <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="receipt-copy font-mono" aria-label="See the transaction on stellar.expert">
          {shortAddress(hash, 5)}
        </a>
      </Field>
    </PlainReceipt>
  );
}

export function FailedReceipt({ title, reason, fields, outcome, at }: { title: string; reason: string; fields: Fields; outcome: string; at: number }) {
  return (
    <PlainReceipt art={CROSS} title={title} note={reason}>
      <List fields={fields} />
      <Field label="Time">
        <When at={at} />
      </Field>
      <Field label="On Stellar">{outcome}</Field>
    </PlainReceipt>
  );
}
