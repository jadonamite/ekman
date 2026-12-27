"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { Address } from "@/components/site/wallet-bar";
import { Failure } from "@/lib/failure";
import { NAME_DOMAIN, paymentName } from "@/lib/names";
import { signText, type Owner } from "@/lib/owner";
import { alertsMessage, nameMessage } from "@/lib/signed-requests";
import { FIELD } from "../add-payout";
import { Section } from "../parts";

const CARD = "rounded-xl border border-rule bg-surface p-4 sm:p-6";

async function post(url: string, body: object): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const json = ((await res?.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  return { ok: Boolean(res?.ok), json };
}

/** Signs `message` as the owner and sends it with `body`. Returns an error to show, or the answer. */
async function signed(owner: Owner, url: string, message: (at: number) => string, body: object) {
  const at = Math.floor(Date.now() / 1000);
  let signature: string;
  try {
    signature = await signText(owner, message(at));
  } catch (err) {
    return { error: err instanceof Failure ? err.message : "The request was not signed." };
  }
  const { ok, json } = await post(url, { ...body, treasury: owner.treasury, at, signature });
  return ok ? { answer: json } : { error: typeof json.error === "string" ? json.error : "Our service did not answer. Try again." };
}

/** The owner's payment name and email alerts. */
export function OwnerSettings({ owner, name, onName }: { owner: Owner; name: string | null; onName: (name: string) => void }) {
  return (
    <Section title="Payment name and alerts">
      <div className="grid gap-4 md:grid-cols-2">
        <NameCard owner={owner} name={name} onName={onName} />
        <AlertsCard owner={owner} />
      </div>
    </Section>
  );
}

function NameCard({ owner, name, onName }: { owner: Owner; name: string | null; onName: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const wanted = String(new FormData(e.currentTarget).get("name")).trim().toLowerCase();
    setBusy(true);
    setError(null);
    const result = await signed(owner, "/api/names", (at) => nameMessage(owner.treasury, wanted, at), { name: wanted });
    setBusy(false);
    if (result.error) return setError(result.error);
    onName(wanted);
    setEditing(false);
  }

  return (
    <div className={CARD}>
      <h3 className="font-semibold">Payment name</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">
        A short name that Stellar wallets with federation support turn into this treasury&apos;s address.
      </p>
      {name && !editing ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <Address address={paymentName(name)} whose="the payment name" label={paymentName(name)} />
          <PillButton variant="ghost" chip={false} onClick={() => setEditing(true)}>
            Change
          </PillButton>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4">
          <label className="text-sm text-ink-2">
            Name
            <div className="flex items-center gap-2">
              <input name="name" required minLength={3} maxLength={32} pattern="[a-z0-9][a-z0-9._\-]{2,31}" autoComplete="off" spellCheck={false} defaultValue={name ?? ""} placeholder="acme-payroll" className={FIELD} />
              <span className="mt-2 whitespace-nowrap font-mono text-sm text-ink-3">*{NAME_DOMAIN}</span>
            </div>
          </label>
          {error && (
            <p role="alert" className="mt-4 text-sm text-ink">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-3">
            {name && (
              <PillButton variant="ghost" chip={false} onClick={() => setEditing(false)} disabled={busy}>
                Close
              </PillButton>
            )}
            <PillButton type="submit" chip={false} disabled={busy}>
              {busy ? "Saving" : "Save name"}
            </PillButton>
          </div>
        </form>
      )}
    </div>
  );
}

function AlertsCard({ owner }: { owner: Owner }) {
  const [state, setState] = useState<{ ready: boolean; to: string | null } | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/alerts?treasury=${owner.treasury}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json: { ready?: boolean; to?: string | null }) => setState({ ready: Boolean(json.ready), to: json.to ?? null }))
      .catch(() => setState({ ready: false, to: null }));
  }, [owner.treasury]);

  async function ask(email: string) {
    setBusy(true);
    setError(null);
    const result = await signed(owner, "/api/alerts", (at) => alertsMessage(owner.treasury, email, at), { email });
    setBusy(false);
    if (result.error) return setError(result.error);
    if (email) setSent(String(result.answer?.sent ?? email));
    else setState((s) => (s ? { ...s, to: null } : s));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void ask(String(new FormData(e.currentTarget).get("email")).trim());
  }

  return (
    <div className={CARD}>
      <h3 className="font-semibold">Email alerts</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">A short note when money is added, a sweep runs or a payout goes out.</p>
      {state === null ? null : !state.ready ? (
        <p className="mt-4 text-sm text-ink-3">Email alerts are not available on this service yet.</p>
      ) : sent ? (
        <p role="status" className="mt-4 text-sm text-ink">
          Check {sent} and open the link in the email to turn alerts on.
        </p>
      ) : state.to ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <span>Alerts go to {state.to}</span>
          <PillButton variant="ghost" chip={false} onClick={() => ask("")} disabled={busy}>
            {busy ? "Stopping" : "Stop alerts"}
          </PillButton>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4">
          <label className="text-sm text-ink-2">
            Email
            <input name="email" type="email" required maxLength={68} autoComplete="email" placeholder="you@company.com" className={FIELD} />
          </label>
          <div className="mt-4 flex justify-end">
            <PillButton type="submit" chip={false} disabled={busy}>
              {busy ? "Sending" : "Send confirmation"}
            </PillButton>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
    </div>
  );
}
