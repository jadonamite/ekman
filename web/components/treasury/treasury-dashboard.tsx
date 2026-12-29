"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { AppHeader, balancePath } from "@/components/site/app-header";
import { txUrl } from "@/lib/format";
import { NETWORK } from "@/lib/network";
import type { TreasurySnapshot } from "@/lib/types";
import { BalanceSections } from "./dashboard/balance-sections";
import { Controls } from "./dashboard/controls";
import { Balance, ExampleNote, NextMove, NotDeployed, ReadAt } from "./dashboard/headings";
import { OverviewGrid } from "./dashboard/overview-grid";
import { PayoutsSection } from "./dashboard/payouts-section";
import { States } from "./dashboard/states";
import { useActions } from "./dashboard/use-actions";
import { useTreasury } from "./dashboard/use-treasury";
import { DepositForm } from "./deposit";
import { ActionDialog } from "./opening/action-dialog";
import { ExternalLink, PanelBody } from "./parts";
import { useZone } from "./use-zone";
import { WithdrawForm } from "./withdraw";

/**
 * A treasury on two pages that share one live copy of it. The dashboard at `base` says what happens
 * next; the page under it holds the balance, orders and history.
 */
export function TreasuryDashboard({ initial, scenario, base }: { initial: TreasurySnapshot; scenario: string | null; base: string }) {
  const onBalance = usePathname() === balancePath(base);
  const { snap, saved, owner, wallet, refreshing, stale, refresh } = useTreasury(initial, scenario);
  const [adding, setAdding] = useState(false);
  /** The money form that is open, if any. */
  const [form, setForm] = useState<"deposit" | "withdraw" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [allHistory, setAllHistory] = useState(false);
  const { pending, notice, setNotice, job, progress, popup, setPopup, send, run, again } = useActions({
    owner,
    snap,
    refresh,
    onDone: (name) => {
      if (name === "add") setAdding(false);
      if (name === "withdraw" || name === "deposit") setForm(null);
    },
  });
  const canAct = snap.actionsEnabled || owner !== null;

  const shownPage = useRef(onBalance);
  useEffect(() => {
    if (shownPage.current === onBalance) return;
    shownPage.current = onBalance;
    scrollTo(0, 0);
    setNotice(null);
    setForm(null);
  }, [onBalance, setNotice]);

  const sample = snap.source === "fixture";
  const zone = useZone(sample);
  const overview = snap.overview.status === "ready" ? snap.overview.data : null;

  const plan = overview?.plan;
  const empty = plan !== undefined && [plan.cash, plan.shares, plan.pendingCashIn, plan.pendingSubscriptions].every((n) => BigInt(n) === 0n);
  const canMove = owner !== null && overview !== null;
  const noCash = wallet === null || wallet === "0";
  const getCash = (first: boolean) =>
    canMove && NETWORK.testCash !== null && noCash ? (
      <PillButton variant={first ? undefined : "ghost"} chip={first} onClick={() => run("test-usdc", "test-usdc")} disabled={pending !== null}>
        {pending === "test-usdc" ? "Getting test USDC" : "Get test USDC"}
      </PillButton>
    ) : null;
  const addMoney = (first: boolean) =>
    canMove && form !== "deposit" ? (
      <PillButton variant={first ? undefined : "ghost"} chip={first} onClick={() => setForm("deposit")} disabled={pending !== null}>
        Add money
      </PillButton>
    ) : null;

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader address={saved?.address ?? null} base={base} />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-8 sm:px-6 sm:py-12">
        {snap.source === "none" ? (
          <NotDeployed />
        ) : (
          <>
            {snap.source === "testnet" && !snap.owner && <ExampleNote hasOwn={saved !== null} />}
            <div className="space-y-8">
              {onBalance ? (
                <Balance snap={snap} overview={overview}>
                  {addMoney(true)}
                  {canMove && !empty && form !== "withdraw" && (
                    <PillButton variant="ghost" chip={false} onClick={() => setForm("withdraw")} disabled={pending !== null}>
                      Withdraw
                    </PillButton>
                  )}
                  <ReadAt snap={snap} stale={stale} zone={zone} />
                </Balance>
              ) : (
                <NextMove sample={sample} zone={zone} snap={snap} overview={overview} empty={empty ? (owner ? "yours" : "theirs") : null}>
                  {empty && form !== "deposit" && getCash(true)}
                  {empty && addMoney(!noCash)}
                  {canAct && overview && !overview.paused && !(empty && owner) && (
                    <PillButton onClick={() => run("sweep", "sweep")} disabled={pending !== null}>
                      {pending === "sweep" ? "Sweeping" : "Sweep now"}
                    </PillButton>
                  )}
                  <ReadAt snap={snap} stale={stale} zone={zone} />
                </NextMove>
              )}

              {form === "deposit" && (onBalance || empty) && (
                <DepositForm
                  cashCode={snap.cashCode}
                  wallet={wallet}
                  busy={pending === "deposit"}
                  disabled={pending !== null}
                  getCash={getCash(false)}
                  onCancel={() => setForm(null)}
                  onSubmit={(values) => send("deposit", "deposit", values)}
                />
              )}

              {onBalance && form === "withdraw" && (
                <WithdrawForm
                  cashCode={snap.cashCode}
                  payTo={snap.payees?.[0]?.address ?? ""}
                  busy={pending === "withdraw"}
                  onCancel={() => setForm(null)}
                  onSubmit={async (values) => {
                    const error = await send("withdraw", "withdraw", values);
                    if (error === null) setForm(null);
                    return error;
                  }}
                />
              )}

              {notice && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl border border-edge bg-surface px-4 py-1 text-sm"
                >
                  <span className="py-3">{notice.text}</span>
                  {notice.hash && <ExternalLink href={txUrl(notice.hash)}>View transaction</ExternalLink>}
                </div>
              )}

              {overview && <States overview={overview} snap={snap} zone={zone} />}

              {onBalance ? (
                snap.overview.status === "error" && (
                  <PanelBody panel={snap.overview} busy={refreshing} onRetry={refresh}>
                    {() => null}
                  </PanelBody>
                )
              ) : (
                <OverviewGrid
                  snap={snap}
                  overview={overview}
                  zone={zone}
                  refreshing={refreshing}
                  refresh={refresh}
                  picked={picked}
                  onPick={setPicked}
                />
              )}
            </div>

            {!onBalance && (
              <PayoutsSection
                snap={snap}
                overview={overview}
                zone={zone}
                sample={sample}
                isOwner={owner !== null}
                canAct={canAct}
                adding={adding}
                setAdding={setAdding}
                pending={pending}
                refreshing={refreshing}
                refresh={refresh}
                send={send}
                run={run}
              />
            )}

            {onBalance && canMove && <Controls overview={overview} cashCode={snap.cashCode} pending={pending} send={send} run={run} />}

            {onBalance && (
              <BalanceSections
                snap={snap}
                zone={zone}
                refreshing={refreshing}
                refresh={refresh}
                allHistory={allHistory}
                setAllHistory={setAllHistory}
              />
            )}
          </>
        )}
      </main>
      {job && progress && (
        <ActionDialog
          progress={progress}
          text={job.text}
          owner={owner}
          shown={popup}
          onClose={() => setPopup(false)}
          onRetry={() => again()}
          onCheck={() => progress.state === "failed" && again(progress.failure.check)}
        />
      )}
    </div>
  );
}
