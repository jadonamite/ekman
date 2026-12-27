"use client";

import { PillButton } from "@/components/kit/PillButton";
import type { TreasurySnapshot } from "@/lib/types";
import { Message, PanelBody, Section } from "../parts";
import { History, Orders } from "./tables";

const HISTORY_SHOWN = 8;

/** The balance page's open orders and history. */
export function BalanceSections({
  snap,
  zone,
  refreshing,
  refresh,
  allHistory,
  setAllHistory,
}: {
  snap: TreasurySnapshot;
  zone: string;
  refreshing: boolean;
  refresh: () => Promise<void>;
  allHistory: boolean;
  setAllHistory: (all: boolean) => void;
}) {
  const now = snap.fetchedAt;
  return (
    <>
      <Section title="Open orders">
        <PanelBody panel={snap.openOrders} busy={refreshing} onRetry={refresh}>
          {(orders) =>
            orders.length === 0 ? (
              <Message title="No open orders">
                An order appears here when a sweep moves cash into or out of the fund. It remains here until settlement is
                complete.
              </Message>
            ) : (
              <Orders orders={orders} now={now} zone={zone} cashCode={snap.cashCode} shareCode={snap.shareCode} />
            )
          }
        </PanelBody>
      </Section>

      <Section
        title="History"
        aside={
          snap.history.status === "ready" && snap.history.data.length > HISTORY_SHOWN ? (
            <PillButton variant="ghost" chip={false} onClick={() => setAllHistory(!allHistory)}>
              {allHistory ? "Show fewer" : `Show all ${snap.history.data.length}`}
            </PillButton>
          ) : null
        }
      >
        <PanelBody panel={snap.history} busy={refreshing} onRetry={refresh}>
          {(entries) =>
            entries.length === 0 ? (
              <Message title="Nothing has happened yet">
                Sweeps, settlements and payouts will appear here as the treasury contract records them.
              </Message>
            ) : (
              <History
                entries={allHistory ? entries : entries.slice(0, HISTORY_SHOWN)}
                now={now}
                zone={zone}
                treasury={snap.treasury}
                cashCode={snap.cashCode}
                shareCode={snap.shareCode}
              />
            )
          }
        </PanelBody>
      </Section>
    </>
  );
}
