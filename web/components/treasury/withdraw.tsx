"use client";

import { useState, type FormEvent } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { FIELD } from "./add-payout";

export function WithdrawForm({
  cashCode,
  payTo,
  busy,
  onSubmit,
  onCancel,
}: {
  cashCode: string;
  payTo: string;
  busy: boolean;
  onSubmit: (values: { to: string; amount: string }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    setError(await onSubmit({ to: String(data.get("to")), amount: String(data.get("amount")) }));
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-rule bg-surface p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm text-ink-2 sm:col-span-2">
          Send to
          <input name="to" required autoComplete="off" spellCheck={false} defaultValue={payTo} className={FIELD} />
        </label>
        <label className="text-sm text-ink-2">
          Amount in {cashCode}
          <input name="amount" required inputMode="decimal" autoComplete="off" placeholder="1000.00" className={FIELD} />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        <PillButton variant="ghost" chip={false} onClick={onCancel} disabled={busy}>
          Close
        </PillButton>
        <PillButton type="submit" chip={false} disabled={busy}>
          {busy ? "Withdrawing" : "Withdraw"}
        </PillButton>
      </div>
    </form>
  );
}
