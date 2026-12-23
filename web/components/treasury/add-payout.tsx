"use client";

import { useState, type FormEvent } from "react";
import { PillButton } from "@/components/kit/PillButton";

const FIELD =
  "mt-2 h-11 w-full rounded-xl border border-edge bg-plane px-3 font-mono text-base text-ink placeholder:text-ink-3 sm:text-sm";

export function AddPayoutForm({
  cashCode,
  busy,
  onSubmit,
  onCancel,
}: {
  cashCode: string;
  busy: boolean;
  /** Returns an error to show in the form, or null once the payout is added. */
  onSubmit: (values: { payee: string; amount: string; minutes: number }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    setError(
      await onSubmit({
        payee: String(data.get("payee")),
        amount: String(data.get("amount")),
        minutes: Number(data.get("minutes")),
      })
    );
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-rule bg-surface p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <label className="text-sm text-ink-2 sm:col-span-2">
          Payee address
          <input name="payee" required autoComplete="off" spellCheck={false} placeholder="G..." className={FIELD} />
        </label>
        <label className="text-sm text-ink-2">
          Amount in {cashCode}
          <input name="amount" required inputMode="decimal" autoComplete="off" placeholder="5000.00" className={FIELD} />
        </label>
        <label className="text-sm text-ink-2">
          Due in minutes
          <input name="minutes" required inputMode="numeric" pattern="[0-9]+" defaultValue="20" className={FIELD} />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        <PillButton variant="ghost" chip={false} onClick={onCancel} disabled={busy}>
          Cancel
        </PillButton>
        <PillButton type="submit" chip={false} disabled={busy}>
          {busy ? "Adding" : "Add payout"}
        </PillButton>
      </div>
    </form>
  );
}
