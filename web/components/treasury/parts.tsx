import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import type { ReactNode } from "react";
import { PillButton } from "@/components/kit/PillButton";
import type { Panel } from "@/lib/types";

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-3">{children}</p>;
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-[44px] items-center gap-1 underline decoration-edge underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-3"
    >
      {children}
      <ArrowUpRight size={12} weight="bold" aria-hidden />
    </a>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Message({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-rule bg-surface p-4 sm:p-6">
      <p className="font-medium">{title}</p>
      <div className="mt-1 max-w-prose text-sm leading-relaxed text-ink-2">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "h-32" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-xl border border-rule bg-surface ${className}`} />;
}

/** Shows a panel's data, or a retry when its read failed. */
export function PanelBody<T>({
  panel,
  busy,
  onRetry,
  skeleton,
  children,
}: {
  panel: Panel<T>;
  busy: boolean;
  onRetry: () => void;
  skeleton?: string;
  children: (data: T) => ReactNode;
}) {
  if (panel.status === "ready") return <>{children(panel.data)}</>;
  if (busy) {
    return (
      <div role="status">
        <span className="sr-only">Loading</span>
        <Skeleton className={skeleton} />
      </div>
    );
  }
  return (
    <Message
      title="Could not load this from testnet"
      action={
        <PillButton variant="ghost" chip={false} onClick={onRetry}>
          Try again
        </PillButton>
      }
    >
      {panel.error}
    </Message>
  );
}

export interface LedgerRow {
  key: string;
  title: ReactNode;
  detail: ReactNode;
  when: ReactNode;
  amount: ReactNode;
  end: ReactNode;
}

/** A five-column table that folds into stacked rows on a phone. */
export function Ledger({ heads, rows, label }: { heads: [string, string, string, string, string]; rows: LedgerRow[]; label: string }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border border-rule bg-plane md:block">
        <table className="w-full table-fixed text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="bg-surface font-mono text-xs uppercase tracking-[0.12em] text-ink-3">
            <tr>
              {heads.map((head, i) => (
                <th key={i} scope="col" className={`px-4 py-3 font-medium ${i >= 3 ? "text-right" : "text-left"}`}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="h-[52px] border-t border-rule">
                <td className="px-4 py-1 font-medium">{r.title}</td>
                <td className="px-4 py-1 font-mono text-ink-2">{r.detail}</td>
                <td className="px-4 py-1 text-ink-2">{r.when}</td>
                <td className="px-4 py-1 text-right font-mono tnum">{r.amount}</td>
                <td className="px-4 py-1 text-right text-ink-2">{r.end}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label={label} className="overflow-hidden rounded-xl border border-rule bg-plane md:hidden">
        {rows.map((r) => (
          <li key={r.key} className="border-t border-rule p-4 text-sm first:border-t-0">
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-medium">{r.title}</span>
              <span className="font-mono tnum">{r.amount}</span>
            </div>
            <div className="mt-1 text-ink-2">{r.when}</div>
            <div className="flex min-h-[44px] items-center justify-between gap-4 text-ink-2">
              <span className="font-mono">{r.detail}</span>
              <span>{r.end}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
