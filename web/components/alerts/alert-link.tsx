"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppHeader } from "@/components/site/app-header";
import { PillButton, PillLink } from "@/components/kit/PillButton";

type Kind = "confirm" | "stop";

const COPY: Record<Kind, { title: string; body: string; action: string; busy: string; done: (to: string) => string }> = {
  confirm: {
    title: "Confirm email alerts",
    body: "Ekman will email this address when a sweep moves money and when a payout goes out.",
    action: "Confirm alerts",
    busy: "Confirming...",
    done: (to) => `Alerts are on. They go to ${to}.`,
  },
  stop: {
    title: "Stop email alerts",
    body: "Ekman will stop emailing this address about the treasury.",
    action: "Stop alerts",
    busy: "Stopping...",
    done: () => "Alerts are off. You will get no more emails about this treasury.",
  },
};

/** The page an alert email links to. The change happens on a button press, so mail scanners that open links change nothing. */
export function AlertLink({ kind }: { kind: Kind }) {
  const token = useSearchParams().get("t") ?? "";
  const copy = COPY[kind];
  const [state, setState] = useState<{ step: "idle" | "busy" | "done" | "error"; text?: string }>({ step: "idle" });

  async function send() {
    setState({ step: "busy" });
    try {
      const res = await fetch(`/api/alerts/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token }),
      });
      const body = (await res.json().catch(() => ({}))) as { to?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Try the link again.");
      setState({ step: "done", text: copy.done(body.to ?? "your address") });
    } catch (err) {
      setState({ step: "error", text: err instanceof Error ? err.message : "Something went wrong." });
    }
  }

  return (
    <>
      <AppHeader address={null} base={null} />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center gap-6 px-4 sm:px-6">
        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">{copy.title}</h1>
        {!token ? (
          <p className="max-w-prose text-ink-2">This link is missing its code. Open it again from the email.</p>
        ) : state.step === "done" ? (
          <>
            <p className="max-w-prose text-ink-2" role="status">{state.text}</p>
            <PillLink href="/treasury">Go to your treasury</PillLink>
          </>
        ) : (
          <>
            <p className="max-w-prose text-ink-2">{copy.body}</p>
            {state.step === "error" && (
              <p className="max-w-prose text-ink" role="alert">{state.text}</p>
            )}
            <PillButton onClick={send} disabled={state.step === "busy"}>
              {state.step === "busy" ? copy.busy : copy.action}
            </PillButton>
          </>
        )}
      </main>
    </>
  );
}
