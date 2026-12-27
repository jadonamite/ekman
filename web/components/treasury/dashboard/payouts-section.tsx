"use client";

import { PillButton } from "@/components/kit/PillButton";
import type { Overview, TreasurySnapshot } from "@/lib/types";
import { AddPayoutForm } from "../add-payout";
import { Message, PanelBody, Section } from "../parts";
import { Payouts } from "./tables";

/** Upcoming payouts, with the add form and each payout's Pay and Cancel buttons. */
export function PayoutsSection({
  snap,
  overview,
  zone,
  sample,
  isOwner,
  canAct,
  adding,
  setAdding,
  pending,
  refreshing,
  refresh,
  send,
  run,
}: {
  snap: TreasurySnapshot;
  overview: Overview | null;
  zone: string;
  sample: boolean;
  isOwner: boolean;
  canAct: boolean;
  adding: boolean;
  setAdding: (adding: boolean) => void;
  pending: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  send: (name: string, path: string, body: object) => Promise<string | null>;
  run: (name: string, path: string, body?: object) => Promise<void>;
}) {
  return (
    <Section
      title="Upcoming payouts"
      aside={
        canAct && !adding ? (
          <PillButton variant="ghost" chip={false} onClick={() => setAdding(true)} disabled={pending !== null}>
            Add payout
          </PillButton>
        ) : null
      }
    >
      {adding && (
        <AddPayoutForm
          cashCode={snap.cashCode}
          payees={snap.payees}
          minutes={isOwner ? 12 : 20}
          busy={pending === "add"}
          onCancel={() => setAdding(false)}
          onSubmit={async (values) => {
            const error = await send("add", "add-payout", values);
            if (error === null) setAdding(false);
            return error;
          }}
        />
      )}
      <PanelBody panel={snap.payouts} busy={refreshing} onRetry={refresh}>
        {(payouts) =>
          payouts.length === 0 ? (
            <Message title="No payouts scheduled yet">
              {isOwner
                ? "Add your first payout and Ekman will include it in its treasury plan."
                : "Payouts the owner adds appear here with their payee, amount and due time."}
            </Message>
          ) : (
            <Payouts
              payouts={payouts}
              now={snap.fetchedAt}
              zone={zone}
              sample={sample}
              shortId={overview?.plan.shortPayout ?? null}
              pay={
                canAct && !overview?.paused
                  ? (p) => (
                      <PillButton chip={false} disabled={pending !== null} onClick={() => run(`pay-${p.id}`, "pay", { id: p.id })}>
                        {pending === `pay-${p.id}` ? "Paying" : "Pay"}
                      </PillButton>
                    )
                  : null
              }
              cancel={
                isOwner
                  ? (p) => (
                      <PillButton
                        variant="ghost"
                        chip={false}
                        disabled={pending !== null}
                        onClick={() => run(`cancel-${p.id}`, "cancel", { id: p.id })}
                      >
                        {pending === `cancel-${p.id}` ? "Cancelling" : "Cancel"}
                      </PillButton>
                    )
                  : null
              }
            />
          )
        }
      </PanelBody>
    </Section>
  );
}
