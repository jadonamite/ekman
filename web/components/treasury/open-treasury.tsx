"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PillButton, PillLink } from "@/components/kit/PillButton";
import { Failure } from "@/lib/failure";
import { canOpen, openTreasury, useOwner, type Opened, type Waiting } from "@/lib/owner";
import { OpeningDialog, STEPS, type Opening } from "./opening/dialog";

/** A step that takes longer than this gets a word of explanation. */
const SLOW_MS = 20_000;
/** Each step is shown at least this long. Two can finish in the same ledger. */
const STEP_MS = 900;
const LAST = STEPS.length - 1;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Kind = "guest" | "wallet";

/** Offers a visitor their own treasury, or the way back to the one they opened. */
export function OpenTreasury() {
  const router = useRouter();
  const saved = useOwner();
  const [kind, setKind] = useState<Kind>("guest");
  const [opening, setOpening] = useState<Opening | null>(null);
  const [shown, setShown] = useState(false);
  const pacer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(pacer.current), []);

  const step = opening?.state === "working" ? opening.step : null;
  useEffect(() => {
    if (step === null) return;
    const timer = setTimeout(() => setOpening((o) => (o?.state === "working" ? { ...o, slow: true } : o)), SLOW_MS);
    return () => clearTimeout(timer);
  }, [step]);

  if (!canOpen) return null;

  const busy = opening?.state === "wallet" || opening?.state === "working" || opening?.state === "checking";
  const home = opening?.state === "opened" ? opening.opened.treasury : saved?.treasury;

  async function open(next: Kind) {
    setShown(true);
    if (busy) return;
    setKind(next);
    setOpening(next === "wallet" ? { state: "wallet" } : { state: "working", step: 0, slow: false, waitingFor: null });
    const started = Date.now();
    // The step on screen follows the real one and never passes it.
    let real = -1;
    let onScreen = -1;
    let waitingFor: Waiting | null = null;
    const show = () =>
      setOpening((o) => ({ state: "working", step: onScreen, waitingFor, slow: o?.state === "working" && o.step === onScreen && o.slow }));
    pacer.current = setInterval(() => {
      if (onScreen >= real) return;
      onScreen += 1;
      show();
    }, STEP_MS);
    try {
      const opened = await openTreasury(next, (news) => {
        real = Math.max(real, news.step ?? 0);
        if (news.waitingFor !== undefined) waitingFor = news.waitingFor;
        onScreen = Math.max(onScreen, 0);
        show();
      });
      router.prefetch(`/treasury/${opened.treasury}`);
      // A treasury opened earlier has no steps to show.
      if (opened.at * 1000 > started - 5_000) {
        real = LAST;
        while (onScreen < LAST) await sleep(100);
        await sleep(STEP_MS);
      }
      setOpening({ state: "opened", opened });
    } catch (err) {
      fail(err, STEPS[real] ?? null);
    } finally {
      clearInterval(pacer.current);
    }
  }

  function fail(err: unknown, step: string | null) {
    const failure = err instanceof Failure ? err : new Failure("site");
    if (!(err instanceof Failure)) console.error("[open]", err);
    setOpening({ state: "failed", failure, step: failure.why === "refused" ? null : step, at: Math.floor(Date.now() / 1000) });
  }

  /** Looks for a treasury whose opening was not confirmed. */
  async function check() {
    if (opening?.state !== "failed" || !opening.failure.check) return;
    setOpening({ state: "checking" });
    try {
      setOpening({ state: "opened", opened: (await opening.failure.check()) as Opened });
    } catch (err) {
      fail(err, null);
    }
  }

  return (
    <section className="dot-card flex flex-wrap items-center justify-between gap-6 p-4 sm:p-6">
      <div className="max-w-xl">
        <h2 className="text-xl font-semibold tracking-tight">{home ? "Your treasury is running" : "Open your own treasury"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          {home
            ? "Add payouts, move cash and watch them get paid, even with this page closed."
            : "Get 250,000 test dollars in a treasury only you control. Schedule payouts and Ekman pays them on time. It is free, takes under a minute and needs no wallet."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {home ? (
          <PillLink href={`/treasury/${home}`}>Go to your treasury</PillLink>
        ) : busy ? (
          <PillButton onClick={() => setShown(true)}>Show progress</PillButton>
        ) : (
          <>
            <PillButton onClick={() => open("guest")}>Open a treasury</PillButton>
            <PillButton variant="ghost" chip={false} onClick={() => open("wallet")}>
              Use Varial wallet
            </PillButton>
          </>
        )}
      </div>
      {opening && (
        <OpeningDialog
          opening={opening}
          shown={shown}
          onClose={() => setShown(false)}
          onRetry={() => open(kind)}
          onCheck={check}
          onEnter={() => home && router.push(`/treasury/${home}`)}
        />
      )}
    </section>
  );
}
