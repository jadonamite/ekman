"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlowDots } from "@/components/dots/flow-dots";
import { PillButton, PillLink } from "@/components/kit/PillButton";
import { SelectMenu } from "@/components/kit/SelectMenu";
import { AppHeader, balancePath } from "@/components/site/app-header";
import { Address } from "@/components/site/wallet-bar";
import {
  HISTORY_TEXT,
  addressUrl,
  contractUrl,
  dateTime,
  describeNextMove,
  formatUnits,
  parseUnits,
  relativeTime,
  shortAddress,
  timeFrom,
  txUrl,
  zoneName,
} from "@/lib/format";
import { flowAhead, flowSoFar } from "@/lib/flow";
import type { HistoryEntry, Order, Overview, Panel, Payout, TreasurySnapshot } from "@/lib/types";
import { Failure } from "@/lib/failure";
import { NETWORK } from "@/lib/network";
import { act, getTestCash, readWallet, useOwner, type Stage } from "@/lib/owner";
import { AddPayoutForm } from "./add-payout";
import { CashCard } from "./cards/cash";
import { CutoffCard } from "./cards/cutoff";
import { PayoutsCard } from "./cards/payouts";
import { PilesCard } from "./cards/piles";
import { DepositForm } from "./deposit";
import { Eyebrow, ExternalLink, Ledger, Message, PanelBody, Section } from "./parts";
import { ActionDialog, type ActionText, type Progress } from "./opening/action-dialog";
import { useZone } from "./use-zone";
import { WithdrawForm } from "./withdraw";

const POLL_MS = 15_000;
const OWNED_POLL_MS = 6_000;
const HISTORY_SHOWN = 8;
const PANELS = ["overview", "payouts", "openOrders", "history"] as const;
const VIEWS = [
  { value: "14", label: "Next 14 fund days" },
  { value: "7", label: "Next 7 fund days" },
  { value: "past", label: "So far" },
];

/** An owner's action, kept so that it can be tried or looked up again. */
interface Job {
  name: string;
  path: string;
  body: object;
  text: ActionText;
}

interface Notice {
  text: string;
  hash?: string;
}

/**
 * A treasury on two pages that share one live copy of it. The dashboard at `base` says what happens
 * next; the page under it holds the balance, orders and history.
 */
export function TreasuryDashboard({ initial, scenario, base }: { initial: TreasurySnapshot; scenario: string | null; base: string }) {
  const onBalance = usePathname() === balancePath(base);
  const [snap, setSnap] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [adding, setAdding] = useState(false);
  /** The money form that is open, if any. */
  const [form, setForm] = useState<"deposit" | "withdraw" | null>(null);
  const [wallet, setWallet] = useState<string | null | undefined>(undefined);
  const saved = useOwner();
  const [job, setJob] = useState<Job | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [popup, setPopup] = useState(false);
  /** Set when this browser holds the key, or knows the wallet, of the treasury on the page. */
  const owner = snap.owner && saved?.treasury === snap.treasury && saved?.address === snap.owner ? saved : null;
  const canAct = snap.actionsEnabled || owner !== null;
  const [picked, setPicked] = useState<string | null>(null);
  const [allHistory, setAllHistory] = useState(false);

  const shownPage = useRef(onBalance);
  useEffect(() => {
    if (shownPage.current === onBalance) return;
    shownPage.current = onBalance;
    scrollTo(0, 0);
    setNotice(null);
    setForm(null);
  }, [onBalance]);

  const sample = snap.source === "fixture";
  const live = snap.source === "local" || snap.source === "testnet";
  const zone = useZone(sample);
  const now = snap.fetchedAt;
  const overview = snap.overview.status === "ready" ? snap.overview.data : null;

  const ownerAddress = owner?.address ?? null;
  const refresh = useCallback(async () => {
    setRefreshing(true);
    // An unanswered read keeps the last balance on screen.
    if (ownerAddress) void readWallet(ownerAddress).then((cash) => cash !== undefined && setWallet(cash));
    try {
      const query = initial.owner ? `?id=${initial.treasury}` : scenario ? `?scenario=${encodeURIComponent(scenario)}` : "";
      const res = await fetch(`/api/treasury${query}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const next = (await res.json()) as TreasurySnapshot;
      const failed = PANELS.some((name) => next[name].status === "error");
      // A failed read never replaces figures that are already on screen.
      setSnap((last) => (failed && PANELS.every((name) => last[name].status === "ready") ? last : next));
      setStale(failed);
    } catch {
      setStale(true);
    } finally {
      setRefreshing(false);
    }
  }, [scenario, initial.owner, initial.treasury, ownerAddress]);

  useEffect(() => {
    if (ownerAddress) void readWallet(ownerAddress).then((cash) => cash !== undefined && setWallet(cash));
  }, [ownerAddress]);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, initial.owner ? OWNED_POLL_MS : POLL_MS);
    return () => clearInterval(timer);
  }, [live, refresh, initial.owner]);

  /**
   * Carries out an owner's action in the pop-up. A refusal that a form can fix is returned to the
   * form; everything else is shown on the receipt.
   */
  async function carryOut(next: Job, look?: () => Promise<unknown>): Promise<string | null> {
    if (!owner) return null;
    const tell = (state: Stage) => {
      setJob(next);
      setProgress({ state });
      setPopup(true);
    };
    const at = () => Math.floor(Date.now() / 1000);
    try {
      if (look) tell("checking");
      const hash = look ? String(await look()) : next.path === "test-usdc" ? await getTestCash(owner, tell) : await act(owner, next.path, next.body, tell);
      setJob(next);
      setProgress({ state: "done", hash, at: at() });
      setPopup(true);
      if (next.name === "add") setAdding(false);
      if (next.name === "withdraw" || next.name === "deposit") setForm(null);
      void refresh();
      return null;
    } catch (err) {
      if (!(err instanceof Failure)) console.error("[action]", err);
      const failure = err instanceof Failure ? err : new Failure("site");
      const inForm = next.name === "add" || next.name === "withdraw" || next.name === "deposit";
      if (failure.why === "refused" && inForm) {
        setPopup(false);
        return failure.message;
      }
      setJob(next);
      setProgress({ state: "failed", failure, at: at() });
      setPopup(true);
      return "";
    }
  }

  async function again(look?: () => Promise<unknown>) {
    if (!job) return;
    setPending(job.name);
    const error = await carryOut(job, look);
    setPending(null);
    if (error) setNotice({ text: error });
  }

  /** Sends an action and returns its error, if any. The error is empty when a pop-up shows it. */
  async function send(name: string, path: string, body: object): Promise<string | null> {
    setPending(name);
    setNotice(null);
    if (owner) {
      const error = await carryOut({ name, path, body, text: actionText(path, body, snap) });
      setPending(null);
      return error;
    }
    try {
      const res = await fetch(`/api/actions/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { message?: string; hash?: string; error?: string };
      if (!res.ok) return json.error ?? "The action did not go through. Try again.";
      setNotice({ text: json.message ?? "Done.", hash: json.hash });
      await refresh();
      return null;
    } catch {
      return "The local server did not answer. Check that it is running and try again.";
    } finally {
      setPending(null);
    }
  }

  async function run(name: string, path: string, body: object = {}) {
    const error = await send(name, path, body);
    if (error) setNotice({ text: error });
  }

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
                  {canMove && !empty && !overview.paused && form !== "withdraw" && (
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
                                      <SelectMenu value={view} onChange={setPicked} options={VIEWS} label="Period to show" />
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
              )}
            </div>

            {!onBalance && (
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
                    minutes={owner ? 12 : 20}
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
                        {owner
                          ? "Add your first payout and Ekman will include it in its treasury plan."
                          : "Payouts the owner adds appear here with their payee, amount and due time."}
                      </Message>
                    ) : (
                      <Payouts
                        payouts={payouts}
                        now={now}
                        zone={zone}
                        sample={sample}
                        shortId={overview?.plan.shortPayout ?? null}
                        pay={
                          canAct && !overview?.paused
                            ? (p) => (
                                <PillButton
                                  chip={false}
                                  disabled={pending !== null}
                                  onClick={() => run(`pay-${p.id}`, "pay", { id: p.id })}
                                >
                                  {pending === `pay-${p.id}` ? "Paying" : "Pay"}
                                </PillButton>
                              )
                            : null
                        }
                        cancel={
                          owner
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
            )}

            {onBalance && (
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
                      <PillButton variant="ghost" chip={false} onClick={() => setAllHistory((v) => !v)}>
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

/** Marks the recorded run as an example. */
function ExampleNote({ hasOwn }: { hasOwn: boolean }) {
  return (
    <section className="dot-card flex flex-wrap items-center justify-between gap-6 p-4 sm:p-6">
      <div className="max-w-xl">
        <h2 className="text-xl font-semibold tracking-tight">This is an example</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          It shows a treasury from a test run on 23 December 2026. Yours starts with no scheduled payouts, and only you control it.
        </p>
      </div>
      <PillLink href="/treasury">{hasOwn ? "Go to your treasury" : "Open your own"}</PillLink>
    </section>
  );
}

/** What the receipt says about an owner's action. */
function actionText(path: string, body: object, snap: TreasurySnapshot): ActionText {
  const values = body as Record<string, unknown>;
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const payout = payouts.find((p) => p.id === values.id);
  const money = (raw: string) => `${formatUnits(raw)} ${snap.cashCode}`;
  const typed = () => {
    try {
      return money(String(parseUnits(String(values.amount))));
    } catch {
      return String(values.amount);
    }
  };
  const who = (address: string) => {
    const name = snap.payees?.find((p) => p.address === address)?.name;
    return name ? `${name[0].toUpperCase()}${name.slice(1)} (${shortAddress(address, 4)})` : shortAddress(address);
  };
  const scheduled: ActionText["fields"] = payout
    ? [["Payout", `#${payout.id}, ${money(payout.amount)}`], ["To", who(payout.payee)]]
    : [["Payout", `#${values.id}`]];

  switch (path) {
    case "add-payout":
      return {
        done: "Payout added",
        note: "Ekman pays it when it falls due.",
        failed: "Payout not added",
        fields: [
          ["Amount", typed()],
          ["To", who(String(values.payee))],
          ["Due", `In ${values.minutes} ${values.minutes === 1 ? "minute" : "minutes"}`],
        ],
      };
    case "cancel":
      return { done: "Payout cancelled", note: "This payout has been removed from the schedule.", failed: "Payout not cancelled", fields: scheduled };
    case "pay":
      return { done: "Payout sent", note: "The payment has been sent to the payee.", failed: "Payout not sent", fields: scheduled };
    case "test-usdc": {
      const amount = `${(NETWORK.testCash ?? 0).toLocaleString("en-US")}.00 ${snap.cashCode}`;
      return {
        done: "Test USDC received",
        note: "It is in your wallet. Add it to your treasury next.",
        failed: "Test USDC not sent",
        unchanged: "No test USDC was sent.",
        fields: [["Amount", amount], ["To", "Your wallet"]],
      };
    }
    case "deposit":
      return {
        done: "Money added",
        note: "It has moved from your wallet to your treasury.",
        failed: "Money not added",
        unchanged: "The money is still in your wallet.",
        fields: [["Amount", typed()], ["From", "Your wallet"]],
      };
    case "withdraw":
      return {
        done: "Cash withdrawn",
        note: "The cash has been withdrawn from the treasury.",
        failed: "Cash not withdrawn",
        fields: [["Amount", typed()], ["To", who(String(values.to))]],
      };
    default:
      return { done: "Sweep done", note: "Ekman checked the treasury's payout schedule and placed any orders needed.", failed: "Sweep not done", fields: [] };
  }
}

const H1 = "max-w-4xl text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]";
const HEAD_ROW = "flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink-3";

function ReadAt({ snap, stale, zone }: { snap: TreasurySnapshot; stale: boolean; zone: string }) {
  const now = snap.fetchedAt;
  return (
    <span aria-live="polite">
      {stale ? "Could not refresh. Showing" : "Read at"} {timeFrom(now, now, zone)} {zoneName(now, zone)}
    </span>
  );
}

const EMPTY = {
  yours: {
    headline: "Your treasury is empty",
    why: "Add USDC from your wallet. Ekman keeps enough for your payouts and moves the rest into the fund.",
  },
  theirs: { headline: "This treasury is empty", why: "Its owner has not added any USDC yet." },
};

/** What the treasury does next, and why. */
function NextMove({
  sample,
  zone,
  snap,
  overview,
  empty,
  children,
}: {
  sample: boolean;
  zone: string;
  snap: TreasurySnapshot;
  overview: Overview | null;
  /** Whose empty treasury this is, if it holds nothing. */
  empty: "yours" | "theirs" | null;
  children: ReactNode;
}) {
  const orders = snap.openOrders.status === "ready" ? snap.openOrders.data : [];
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const move = empty ? EMPTY[empty] : overview ? describeNextMove(overview, snap.fetchedAt, zone, orders, payouts) : null;
  return (
    <div className="space-y-4">
      {sample && <span className="inline-block rounded-full bg-ink px-3 py-1 text-xs font-medium text-plane">Sample data</span>}
      <h1 className={H1}>{move?.headline ?? "Dashboard"}</h1>
      {move && <p className="max-w-prose text-base leading-relaxed text-ink-2">{move.why}</p>}
      <div className={HEAD_ROW}>{children}</div>
    </div>
  );
}

/** Everything the treasury holds, and where to find it on the network. */
function Balance({ snap, overview, children }: { snap: TreasurySnapshot; overview: Overview | null; children: ReactNode }) {
  const plan = overview?.plan;
  const moving = plan ? BigInt(plan.pendingCashIn) + BigInt(plan.pendingSubscriptions) : 0n;
  const parts: [string, bigint][] = plan
    ? [
        ["Cash", BigInt(plan.cash)],
        [plan.frozen ? "Frozen" : "Fund", BigInt(plan.shareValue)],
        ["Moving", moving],
      ]
    : [];
  const total = parts.reduce((sum, [, value]) => sum + value, 0n);
  return (
    <div className="space-y-4">
      <h1 className={`${H1} tnum`}>
        {plan ? (
          <>
            <span className="sr-only">Treasury balance: </span>
            {formatUnits(total)} {snap.cashCode}
          </>
        ) : (
          "Treasury"
        )}
      </h1>
      {plan && (
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-base leading-relaxed text-ink-2 tnum">
          {parts.map(([name, value]) => (
            <span key={name}>
              {name} {formatUnits(value)}
            </span>
          ))}
        </p>
      )}
      <div className={HEAD_ROW}>{children}</div>
      {snap.treasury && (
        <div className={HEAD_ROW}>
          <span className="inline-flex items-center gap-3">
            Treasury address
            <Address address={snap.treasury} whose="the treasury" />
          </span>
          <ExternalLink href={contractUrl(snap.treasury)}>Treasury contract</ExternalLink>
        </div>
      )}
    </div>
  );
}

function States({ overview, snap, zone }: { overview: Overview; snap: TreasurySnapshot; zone: string }) {
  const { plan, paused } = overview;
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const short = payouts.find((p) => p.id === plan.shortPayout);
  const heldBefore =
    BigInt(plan.shares) > 0n ||
    (snap.history.status === "ready" && snap.history.data.some((e) => e.kind === "SharesReceived"));

  return (
    <>
      {plan.frozen && (
        <State critical title={heldBefore ? "Fund shares are frozen" : "Waiting for the fund's approval"}>
          {heldBefore
            ? "The fund has blocked this treasury from using its shares. They cannot cover payouts while the freeze remains in place. Upcoming payouts must be covered with available cash."
            : "The fund has not approved this treasury to hold its shares yet. Cash will remain in the treasury until approval is granted."}
        </State>
      )}
      {plan.shortPayout !== null && (
        <State critical title={`Payout #${plan.shortPayout} is short by ${formatUnits(plan.shortAmount)}`}>
          {short ? `It is due ${timeFrom(short.due, snap.fetchedAt, zone)}. ` : ""}
          Add cash to the treasury to cover the difference.
        </State>
      )}
      {paused && <State title="The treasury is paused">No sweeps or payouts will be processed until the owner resumes it.</State>}
    </>
  );
}

function State({ critical = false, title, children }: { critical?: boolean; title: string; children: ReactNode }) {
  return (
    <div
      role={critical ? "alert" : "status"}
      className={`flex gap-3 rounded-xl border p-4 sm:px-6 ${critical ? "border-critical bg-[color-mix(in_srgb,var(--critical)_14%,var(--plane))]" : "border-ink-3 bg-surface"}`}
    >
      <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${critical ? "bg-critical" : "bg-ink"}`} />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-2">{children}</p>
      </div>
    </div>
  );
}

function Payouts({
  payouts,
  now,
  zone,
  sample,
  shortId,
  pay,
  cancel,
}: {
  payouts: Payout[];
  now: number;
  zone: string;
  sample: boolean;
  shortId: string | null;
  pay: ((p: Payout) => ReactNode) | null;
  cancel: ((p: Payout) => ReactNode) | null;
}) {
  return (
    <Ledger
      label="Upcoming payouts"
      heads={["Payout", "Payee", "Due", "Amount", "Status"]}
      rows={payouts.map((p) => {
        const due = p.due <= now;
        return {
          key: p.id,
          title: `#${p.id}`,
          detail: sample ? shortAddress(p.payee) : <ExternalLink href={addressUrl(p.payee)}>{shortAddress(p.payee)}</ExternalLink>,
          when: <When t={p.due} now={now} zone={zone} />,
          amount: <span className="text-cash">{formatUnits(p.amount)}</span>,
          end:
            due && pay ? (
              pay(p)
            ) : p.id === shortId ? (
              <span className="inline-flex items-center gap-2 text-ink">
                <span aria-hidden className="h-2 w-2 rounded-full bg-critical" />
                Short
              </span>
            ) : due ? (
              "Due"
            ) : cancel ? (
              cancel(p)
            ) : (
              "Scheduled"
            ),
        };
      })}
    />
  );
}

function Orders({
  orders,
  now,
  zone,
  cashCode,
  shareCode,
}: {
  orders: Order[];
  now: number;
  zone: string;
  cashCode: string;
  shareCode: string;
}) {
  return (
    <Ledger
      label="Open orders"
      heads={["Order", "Direction", "Settles", "Amount", "Status"]}
      rows={orders.map((o) => ({
        key: o.id,
        title: `#${o.id}`,
        detail: <span className="font-sans">{o.side === "Subscribe" ? "Into the fund" : "Back to cash"}</span>,
        when: <When t={o.settlesAt} now={now} zone={zone} />,
        amount: <Amount raw={o.amountIn} unit={o.side === "Subscribe" ? "cash" : "shares"} cashCode={cashCode} shareCode={shareCode} />,
        end: o.settlesAt <= now ? "Ready to settle" : "Waiting",
      }))}
    />
  );
}

function History({
  entries,
  now,
  zone,
  treasury,
  cashCode,
  shareCode,
}: {
  entries: HistoryEntry[];
  now: number;
  zone: string;
  treasury: string | null;
  cashCode: string;
  shareCode: string;
}) {
  return (
    <Ledger
      label="History"
      heads={["Action", "For", "When", "Amount", "stellar.expert"]}
      rows={entries.map((e, i) => {
        const text = HISTORY_TEXT[e.kind];
        return {
          key: `${e.at}-${e.kind}-${e.id}-${i}`,
          title: text.label,
          detail: <span className="font-sans">{text.about ? `${text.about} #${e.id}` : "Owner"}</span>,
          when: <When t={e.at} now={now} zone={zone} />,
          amount: <Amount raw={e.amount} unit={text.unit} cashCode={cashCode} shareCode={shareCode} />,
          end: e.txHash ? (
            <ExternalLink href={txUrl(e.txHash)}>Transaction</ExternalLink>
          ) : treasury ? (
            <ExternalLink href={contractUrl(treasury)}>Contract</ExternalLink>
          ) : (
            "Sample"
          ),
        };
      })}
    />
  );
}

function Amount({ raw, unit, cashCode, shareCode }: { raw: string; unit: "cash" | "shares"; cashCode: string; shareCode: string }) {
  return (
    <span className={unit === "cash" ? "text-cash" : "text-shares"}>
      {formatUnits(raw)} <span className="text-xs">{unit === "cash" ? cashCode : shareCode}</span>
    </span>
  );
}

function When({ t, now, zone }: { t: number; now: number; zone: string }) {
  return (
    <span className="tnum">
      {dateTime(t, zone)} <span className="whitespace-nowrap text-ink-3">{relativeTime(t, now)}</span>
    </span>
  );
}

function NotDeployed() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Eyebrow>Stellar testnet</Eyebrow>
        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          No treasury is deployed yet
        </h1>
      </div>
      <Message title="Deploy one to testnet">
        Run <code className="font-mono text-ink">pnpm demo</code> from the repository, then reload this page. Cash, fund
        shares, payouts and orders will be read from the new contract.
      </Message>
    </div>
  );
}
