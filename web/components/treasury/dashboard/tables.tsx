import type { ReactNode } from "react";
import { HISTORY_TEXT, addressUrl, contractUrl, dateTime, formatUnits, relativeTime, shortAddress, txUrl } from "@/lib/format";
import type { HistoryEntry, Order, Payout } from "@/lib/types";
import { ExternalLink, Ledger } from "../parts";

export function Payouts({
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

export function Orders({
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

export function History({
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
