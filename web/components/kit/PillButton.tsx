import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import "./pill-button.css";

export type PillVariant = "solid" | "ghost" | "glass";

const cls = (variant: PillVariant, chip: boolean, extra?: string) =>
  ["pill", `pill-${variant}`, chip ? "" : "pill-bare", extra].filter(Boolean).join(" ");

export function PillArrow() {
  return (
    <svg viewBox="0 0 256 256" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M204,64V168a12,12,0,0,1-24,0V93L72.49,200.49a12,12,0,0,1-17-17L163,76H88a12,12,0,0,1,0-24H192A12,12,0,0,1,204,64Z" />
    </svg>
  );
}

function Inner({ children, mark, chip }: { children: ReactNode; mark?: ReactNode; chip: boolean }) {
  return (
    <>
      <span className="pill-text">{children}</span>
      {chip && (
        <span className="pill-chip" aria-hidden="true">
          {mark ?? <PillArrow />}
        </span>
      )}
    </>
  );
}

export function PillLink({
  href,
  children,
  variant = "solid",
  mark,
  chip = true,
  className,
  ...rest
}: {
  href: string;
  children: ReactNode;
  variant?: PillVariant;
  mark?: ReactNode;
  chip?: boolean;
  className?: string;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={cls(variant, chip, className)} {...rest}>
      <Inner mark={mark} chip={chip}>
        {children}
      </Inner>
    </Link>
  );
}

export function PillButton({
  children,
  variant = "solid",
  mark,
  chip = true,
  className,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: PillVariant;
  mark?: ReactNode;
  chip?: boolean;
}) {
  return (
    <button type={type} className={cls(variant, chip, className)} {...rest}>
      <Inner mark={mark} chip={chip}>
        {children}
      </Inner>
    </button>
  );
}
