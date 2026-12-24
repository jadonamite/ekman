"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PillButton, PillLink } from "@/components/kit/PillButton";
import { AppHeader } from "@/components/site/app-header";
import { LogoDraw } from "@/components/site/logo";
import { OWNER_KEY } from "@/lib/consent-key";
import { Failure } from "@/lib/failure";
import { openTreasury, savedTreasury, useOwner, type Opened, type Waiting } from "@/lib/owner";
import { OpeningDialog, STEPS, type Opening } from "./opening/dialog";

/** A step that takes longer than this gets a word of explanation. */
const SLOW_MS = 20_000;
/** Each step is shown at least this long. Two can finish in the same ledger. */
const STEP_MS = 900;
const LAST = STEPS.length - 1;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const QUIET =
  "inline-flex min-h-[44px] items-center text-sm text-ink-2 underline decoration-edge underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-3";

type Kind = "guest" | "wallet";

/** Sends a returning visitor to their treasury before this page is drawn. */
const RETURNING = `(function(){try{
var o=JSON.parse(localStorage.getItem("${OWNER_KEY}"));
if(!o||!o.address||!o.treasury)return;
window.ekmanLeaving=true;
document.currentScript.parentElement.style.visibility="hidden";
location.replace("/treasury/"+encodeURIComponent(o.treasury));
}catch(e){}})()`;

/** Where a visitor opens a treasury. Someone who has one goes straight to it. */
export function StartScreen() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  // Links inside the site do not run the script above.
  useLayoutEffect(() => {
    const treasury = savedTreasury();
    if (!treasury || (window as { ekmanLeaving?: boolean }).ekmanLeaving) return;
    setLeaving(true);
    router.replace(`/treasury/${treasury}`);
  }, [router]);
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
      // Someone who already had a treasury goes straight to it.
      if (opened.at * 1000 < started - 5_000) return router.push(`/treasury/${opened.treasury}`);
      real = LAST;
      while (onScreen < LAST) await sleep(100);
      await sleep(STEP_MS);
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
    <div className="flex flex-1 flex-col" style={leaving ? { visibility: "hidden" } : undefined} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: RETURNING }} />
      <AppHeader address={saved?.address ?? null} base={saved ? `/treasury/${saved.treasury}` : null} />
      <main className="dotgrid dotgrid-dark flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        <LogoDraw className="h-24 w-24" />
        <h1 className="mt-8 max-w-2xl text-[clamp(2rem,5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
          Keep cash for payouts. Put the rest in the fund.
        </h1>
        <div className="mt-8 flex flex-col items-center gap-3">
          {home ? (
            <PillLink href={`/treasury/${home}`}>Go to your treasury</PillLink>
          ) : busy ? (
            <PillButton onClick={() => setShown(true)}>Show progress</PillButton>
          ) : (
            <>
              <PillButton onClick={() => open("wallet")}>Connect Varial</PillButton>
              <button type="button" onClick={() => open("guest")} className={QUIET}>
                Try it without a wallet
              </button>
            </>
          )}
        </div>
        <Link href="/example" className={`mt-8 ${QUIET}`}>
          See an example
        </Link>
      </main>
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
    </div>
  );
}
