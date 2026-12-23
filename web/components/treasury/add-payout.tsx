"use client";

import { useState, type FormEvent } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { SelectMenu } from "@/components/kit/SelectMenu";
import { shortAddress } from "@/lib/format";

export const FIELD =
  "mt-2 h-11 w-full rounded-xl border border-edge bg-plane px-3 font-mono text-base text-ink placeholder:text-ink-3 sm:text-sm";

const OTHER = "other";

export function AddPayoutForm({
  cashCode,
  payees = [],
  minutes = 20,
  busy,
  onSubmit,
  onCancel,
}: {
  cashCode: string;
  /** Test accounts to choose from, next to any other address. */
  payees?: { name: string; address: string }[];
  minutes?: number;
  busy: boolean;
  /** Returns an error to show in the form, or null once the payout is added. */
  onSubmit: (values: { payee: string; amount: string; minutes: number }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [to, setTo] = useState(payees[0]?.address ?? OTHER);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    setError(
      await onSubmit({
        payee: to === OTHER ? String(data.get("payee")) : to,
        amount: String(data.get("amount")),
        minutes: Number(data.get("minutes")),
      })
    );
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-rule bg-surface p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="space-y-4 sm:col-span-2">
          {payees.length > 0 && (
            <div className="text-sm text-ink-2">
              Pay
              <div className="mt-2">
                <SelectMenu
                  value={to}
                  onChange={setTo}
                  label="Who to pay"
                  options={[
                    ...payees.map((p) => ({
                      value: p.address,
                      label: `${p.name[0].toUpperCase()}${p.name.slice(1)} (${shortAddress(p.address, 4)})`,
                    })),
                    { value: OTHER, label: "Another address" },
                  ]}
                />
              </div>
            </div>
          )}
          {to === OTHER && (
            <label className="block text-sm text-ink-2">
              Payee address
              <input name="payee" required autoComplete="off" spellCheck={false} placeholder="G..." className={FIELD} />
            </label>
          )}
        </div>
        <label className="text-sm text-ink-2">
          Amount in {cashCode}
          <input name="amount" required inputMode="decimal" autoComplete="off" placeholder="5000.00" className={FIELD} />
        </label>
        <label className="text-sm text-ink-2">
          Due in minutes
          <input name="minutes" required inputMode="numeric" pattern="[0-9]+" defaultValue={minutes} className={FIELD} />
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
