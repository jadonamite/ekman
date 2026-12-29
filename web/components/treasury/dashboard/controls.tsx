"use client";

import { useState, type FormEvent } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { formatUnits } from "@/lib/format";
import type { Overview } from "@/lib/types";
import { FIELD } from "../add-payout";
import { Section } from "../parts";

/** The owner's switches: take the money out of the fund, pause, and change the buffer rules. */
export function Controls({
  overview,
  cashCode,
  pending,
  send,
  run,
}: {
  overview: Overview;
  cashCode: string;
  pending: string | null;
  send: (name: string, path: string, body: object) => Promise<string | null>;
  run: (name: string, path: string, body?: object) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { policy, paused, investing } = overview;
  const busy = pending !== null;
  const plain = (raw: string) => formatUnits(raw).replace(/,/g, "");

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setError(null);
    const problem = await send("policy", "policy", data);
    setError(problem || null);
    if (problem === null) setEditing(false);
  }

  return (
    <Section title="Controls">
      <p className="max-w-prose text-sm text-ink-2">
        Taking everything out stops investing, so the cash stays in the treasury. Scheduled payouts are still paid.
        Pausing stops sweeps and payouts.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {investing ? (
          <PillButton variant="ghost" chip={false} disabled={busy} onClick={() => run("redeem-all", "redeem-all")}>
            Take everything out of the fund
          </PillButton>
        ) : (
          <PillButton variant="ghost" chip={false} disabled={busy} onClick={() => run("investing", "investing", { on: true })}>
            Resume investing
          </PillButton>
        )}
        <PillButton variant="ghost" chip={false} disabled={busy} onClick={() => run("pause", "pause", { on: !paused })}>
          {paused ? "Resume the treasury" : "Pause the treasury"}
        </PillButton>
        <PillButton variant="ghost" chip={false} disabled={busy} onClick={() => setEditing(!editing)}>
          {editing ? "Close rules" : "Change rules"}
        </PillButton>
      </div>
      {editing && (
        <form onSubmit={save} className="mt-4 rounded-xl border border-rule bg-surface p-4 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm text-ink-2">
              Safety margin in {cashCode}
              <input name="margin" required inputMode="decimal" autoComplete="off" defaultValue={plain(policy.margin)} className={FIELD} />
            </label>
            <label className="text-sm text-ink-2">
              Minimum move in {cashCode}
              <input name="minSweep" required inputMode="decimal" autoComplete="off" defaultValue={plain(policy.minSweep)} className={FIELD} />
            </label>
            <label className="text-sm text-ink-2">
              Lead time in minutes
              <input name="leadMinutes" required inputMode="numeric" autoComplete="off" defaultValue={Math.round(policy.leadSecs / 60)} className={FIELD} />
            </label>
          </div>
          {error && (
            <p role="alert" className="mt-4 text-sm text-ink">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <PillButton type="submit" chip={false} disabled={busy}>
              {pending === "policy" ? "Saving" : "Save rules"}
            </PillButton>
          </div>
        </form>
      )}
    </Section>
  );
}
