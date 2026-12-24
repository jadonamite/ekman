"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { formatUnits } from "@/lib/format";
import { FIELD } from "./add-payout";

/** Moves money from the owner's wallet to the treasury. */
export function DepositForm({
  cashCode,
  wallet,
  busy,
  disabled,
  getCash,
  onSubmit,
  onCancel,
}: {
  cashCode: string;
  /** Dollars in the wallet: null when it holds none, undefined while that is not known. */
  wallet: string | null | undefined;
  busy: boolean;
  disabled: boolean;
  /** The way to get test dollars, where there is one. */
  getCash: ReactNode;
  onSubmit: (values: { amount: string }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    setError(await onSubmit({ amount: String(data.get("amount")) }));
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-rule bg-surface p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm text-ink-2 sm:col-span-2">
          Amount in {cashCode}
          <input name="amount" required autoFocus inputMode="decimal" autoComplete="off" placeholder="1000.00" className={FIELD} />
        </label>
        <div className="text-sm text-ink-2">
          In your wallet
          <p aria-live="polite" className="mt-2 flex min-h-11 items-center font-mono text-base text-ink tnum sm:text-sm">
            {wallet === undefined ? "Reading" : `${formatUnits(wallet ?? 0n)} ${cashCode}`}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        {getCash}
        <PillButton variant="ghost" chip={false} onClick={onCancel} disabled={disabled}>
          Close
        </PillButton>
        <PillButton type="submit" chip={false} disabled={disabled}>
          {busy ? "Adding" : "Add money"}
        </PillButton>
      </div>
    </form>
  );
}
