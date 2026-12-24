"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { FlowDots } from "@/components/dots/flow-dots";
import { PillButton } from "@/components/kit/PillButton";
import { SelectMenu } from "@/components/kit/SelectMenu";
import { NavBar } from "@/components/site/nav-bar";
import { NetworkToggle, WalletBar } from "@/components/site/wallet-bar";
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
import { act, useOwner, type Stage } from "@/lib/owner";
import { AddPayoutForm } from "./add-payout";
import { CashCard } from "./cards/cash";
import { CutoffCard } from "./cards/cutoff";
import { PayoutsCard } from "./cards/payouts";
import { PilesCard } from "./cards/piles";
import { Eyebrow, ExternalLink, Ledger, Message, PanelBody, Section } from "./parts";
import { OpenTreasury } from "./open-treasury";
import { ActionDialog, type ActionText, type Progress } from "./opening/action-dialog";
import { useZone } from "./use-zone";
import { WithdrawForm } from "./withdraw";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/treasury", label: "Treasury" },
];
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

export function TreasuryDashboard({ initial, scenario }: { initial: TreasurySnapshot; scenario: string | null }) {
  const [snap, setSnap] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [adding, setAdding] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const saved = useOwner();
  const [job, setJob] = useState<Job | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [popup, setPopup] = useState(false);
  /** Set when this browser holds the key, or knows the wallet, of the treasury on the page. */
  const owner = snap.owner && saved?.treasury === snap.treasury && saved?.address === snap.owner ? saved : null;
  const canAct = snap.actionsEnabled || owner !== null;
  const [picked, setPicked] = useState<string | null>(null);
  const [allHistory, setAllHistory] = useState(false);

  const sample = snap.source === "fixture";
  const live = snap.source === "local" || snap.source === "testnet";
  const zone = useZone(sample);
  const now = snap.fetchedAt;
  const overview = snap.overview.status === "ready" ? snap.overview.data : null;

  const refresh = useCallback(async () => {
    setRefreshing(true);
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
  }, [scenario, initial.owner, initial.treasury]);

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
      const hash = look ? String(await look()) : await act(owner, next.path, next.body, tell);
      setJob(next);
      setProgress({ state: "done", hash, at: at() });
      setPopup(true);
      if (next.name === "add") setAdding(false);
      if (next.name === "withdraw") setWithdrawing(false);
      void refresh();
      return null;
    } catch (err) {
      if (!(err instanceof Failure)) console.error("[action]", err);
      const failure = err instanceof Failure ? err : new Failure("site");
      const inForm = next.name === "add" || next.name === "withdraw";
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
      <header className="sticky top-0 z-40 border-b border-rule bg-plane">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
          <NavBar
            links={LINKS}
            surface="dark"
            logoHeight={24}
            action={<WalletBar address={saved?.address ?? null} />}
            menuExtra={<NetworkToggle />}
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-8 sm:px-6 sm:py-12">
        {snap.source === "none" ? (
          <NotDeployed />
        ) : (
          <>
            <div className="space-y-8">
              <Head
                sample={sample}
                zone={zone}
                snap={snap}
                overview={overview}
                stale={stale}
                action={
                  canAct && overview && !overview.paused ? (
                    <div className="flex flex-wrap gap-3">
                      <PillButton onClick={() => run("sweep", "sweep")} disabled={pending !== null}>
                        {pending === "sweep" ? "Sweeping" : "Sweep now"}
                      </PillButton>
                      {owner && !withdrawing && (
                        <PillButton variant="ghost" chip={false} onClick={() => setWithdrawing(true)} disabled={pending !== null}>
                          Withdraw
                        </PillButton>
                      )}
                    </div>
                  ) : null
                }
              />

              {!snap.owner && !snap.actionsEnabled && !sample && <OpenTreasury />}

              {withdrawing && (
                <WithdrawForm
                  cashCode={snap.cashCode}
                  payTo={snap.payees?.[0]?.address ?? ""}
                  busy={pending === "withdraw"}
                  onCancel={() => setWithdrawing(false)}
                  onSubmit={async (values) => {
                    const error = await send("withdraw", "withdraw", values);
                    if (error === null) setWithdrawing(false);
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
                              <Message title="Nothing has moved yet">The graph starts with the first sweep or payout.</Message>
                            )
                          }
                        </PanelBody>
                      </div>
                    </div>
                  ) : null
                }
              </PanelBody>
            </div>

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
                    <Message title="No payouts scheduled">
                      {owner
                        ? "Add your first one. Ekman keeps that cash ready and pays it on time."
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

            <Section title="Open orders">
              <PanelBody panel={snap.openOrders} busy={refreshing} onRetry={refresh}>
                {(orders) =>
                  orders.length === 0 ? (
                    <Message title="No open orders">
                      An order appears here when a sweep moves cash in or out of the fund, and leaves once it settles.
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
                      Sweeps, settlements and payouts are listed here as the contract records them.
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
      </main>
      {job && progress && (
        <ActionDialog
          progress={progress}
          text={job.text}
          shown={popup}
          onClose={() => setPopup(false)}
          onRetry={() => again()}
          onCheck={() => progress.state === "failed" && again(progress.failure.check)}
        />
      )}
    </div>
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
      return { done: "Payout cancelled", note: "It is off the schedule.", failed: "Payout not cancelled", fields: scheduled };
    case "pay":
      return { done: "Payout sent", note: "The payee has the money.", failed: "Payout not sent", fields: scheduled };
    case "withdraw":
      return {
        done: "Cash withdrawn",
        note: "It has left the treasury.",
        failed: "Cash not withdrawn",
        fields: [["Amount", typed()], ["To", who(String(values.to))]],
      };
    default:
      return { done: "Sweep done", note: "Ekman checked your plan and placed any order it needs.", failed: "Sweep not done", fields: [] };
  }
}

function Head({
  sample,
  zone,
  snap,
  overview,
  stale,
  action,
}: {
  sample: boolean;
  zone: string;
  snap: TreasurySnapshot;
  overview: Overview | null;
  stale: boolean;
  action: ReactNode;
}) {
  const now = snap.fetchedAt;
  const orders = snap.openOrders.status === "ready" ? snap.openOrders.data : [];
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const move = overview ? describeNextMove(overview, now, zone, orders, payouts) : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Eyebrow>
          {snap.source === "testnet" ? (snap.owner ? "Opened on Stellar testnet" : "Recorded run on Stellar testnet") : "Stellar testnet"} ·
          Stand-in fund · Test dollar
        </Eyebrow>
        {sample && (
          <span className="rounded-full bg-ink px-3 py-1 text-xs font-medium text-plane">Sample data</span>
        )}
      </div>
      <h1 className="max-w-4xl text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
        {move?.headline ?? "Treasury"}
      </h1>
      {move && <p className="max-w-prose text-base leading-relaxed text-ink-2">{move.why}</p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-ink-3">
        {action}
        <span aria-live="polite">
          {stale ? "Could not refresh. Showing" : "Read at"} {timeFrom(now, now, zone)} {zoneName(now, zone)}
        </span>
        {snap.treasury && <ExternalLink href={contractUrl(snap.treasury)}>Treasury contract</ExternalLink>}
      </div>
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
            ? "The fund has blocked this treasury, so its shares cannot pay for anything. Payouts come from cash until the fund lifts the freeze."
            : "The fund has not approved this treasury to hold shares. Cash stays put until it does."}
        </State>
      )}
      {plan.shortPayout !== null && (
        <State critical title={`Payout #${plan.shortPayout} is short by ${formatUnits(plan.shortAmount)}`}>
          {short ? `It is due ${timeFrom(short.due, snap.fetchedAt, zone)}. ` : ""}
          Add cash to the treasury to cover it.
        </State>
      )}
      {paused && <State title="The treasury is paused">No sweeps or payouts go out until the owner resumes it.</State>}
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
