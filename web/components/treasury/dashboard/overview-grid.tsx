"use client";

import { useMemo } from "react";
import { FlowDots } from "@/components/dots/flow-dots";
import { SelectMenu } from "@/components/kit/SelectMenu";
import { flowAhead, flowSoFar } from "@/lib/flow";
import type { Overview, Panel, TreasurySnapshot } from "@/lib/types";
import { CashCard } from "../cards/cash";
import { CutoffCard } from "../cards/cutoff";
import { PayoutsCard } from "../cards/payouts";
import { PilesCard } from "../cards/piles";
import { Message, PanelBody } from "../parts";

const VIEWS = [
  { value: "14", label: "Next 14 fund days" },
  { value: "7", label: "Next 7 fund days" },
  { value: "past", label: "So far" },
];

/** The dashboard's cards and the cash and fund graph, past or projected. */
export function OverviewGrid({
  snap,
  overview,
  zone,
  refreshing,
  refresh,
  picked,
  onPick,
}: {
  snap: TreasurySnapshot;
  overview: Overview | null;
  zone: string;
  refreshing: boolean;
  refresh: () => Promise<void>;
  /** The period chosen in the menu, if one was. */
  picked: string | null;
  onPick: (view: string) => void;
}) {
  const now = snap.fetchedAt;
  const soFar = useMemo(
    () => (overview && snap.history.status === "ready" ? flowSoFar(snap.history.data, overview, now) : null),
    [now, overview, snap.history]
  );
  // With nothing left to pay, the past says more than a flat projection.
  const idle = snap.payouts.status === "ready" && snap.payouts.data.length === 0;
  const view = picked ?? (idle && soFar ? "past" : "14");
  const ahead = useMemo(
    () =>
      overview && snap.payouts.status === "ready" && snap.openOrders.status === "ready"
        ? flowAhead({ now, overview, payouts: snap.payouts.data, orders: snap.openOrders.data, days: view === "7" ? 7 : 14 })
        : null,
    [now, overview, snap.payouts, snap.openOrders, view]
  );
  const flow = view === "past" ? soFar : ahead;
  const total = (flow?.payouts ?? []).reduce((sum, p) => sum + p.amount, 0);
  const figuresPanel = snap.overview.status === "error" ? snap.overview : snap.payouts;
  const flowPanel: Panel<unknown> =
    snap.overview.status === "error"
      ? snap.overview
      : view === "past"
        ? snap.history
        : snap.payouts.status === "error"
          ? snap.payouts
          : snap.openOrders;

  return (
    <PanelBody panel={figuresPanel} busy={refreshing} onRetry={refresh} skeleton="h-[720px]">
      {() =>
        overview && snap.payouts.status === "ready" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <CashCard overview={overview} code={snap.cashCode} />
            <PilesCard overview={overview} code={snap.cashCode} />
            <CutoffCard overview={overview} read={now} zone={zone} />
            <PayoutsCard
              overview={overview}
              soFar={soFar}
              payouts={snap.payouts.data}
              read={now}
              zone={zone}
              code={snap.cashCode}
            />
            <div className="grid md:col-span-2">
              <PanelBody panel={flowPanel} busy={refreshing} onRetry={refresh} skeleton="h-[360px]">
                {() =>
                  flow ? (
                    <FlowDots
                      flow={flow}
                      zone={zone}
                      title="Cash and fund"
                      sub={
                        view === "past"
                          ? `Paid out ${total.toLocaleString("en-US")}. Shares at today's price`
                          : overview.paused
                            ? "Paused. This is what happens if it resumes now"
                            : `Projected, with ${total.toLocaleString("en-US")} to pay out`
                      }
                      aside={
                        <div className="w-56">
                          <SelectMenu value={view} onChange={onPick} options={VIEWS} label="Period to show" />
                        </div>
                      }
                    />
                  ) : (
                    <Message title="Nothing has moved yet">The graph will start when the first sweep or payout takes place.</Message>
                  )
                }
              </PanelBody>
            </div>
          </div>
        ) : null
      }
    </PanelBody>
  );
}
