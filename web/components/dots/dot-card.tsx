import type { ReactNode } from "react";

export function DotCard({
  title,
  sub,
  aside,
  left,
  right,
  className = "",
  children,
}: {
  title: string;
  sub?: string;
  aside?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`dot-card flex min-w-0 flex-col p-4 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium leading-6">{title}</h2>
          {sub && <p className="text-sm leading-5 text-ink-3">{sub}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-6 flex flex-1 flex-col justify-between gap-6">{children}</div>
      {(left || right) && (
        <div className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <span className="text-ink-3">{left}</span>
          <span className="font-medium tnum">{right}</span>
        </div>
      )}
    </section>
  );
}
