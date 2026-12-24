"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoLockup } from "./logo";

export interface NavItem {
  href: string;
  label: string;
}

export function NavBar({
  links,
  surface = "light",
  action,
  logoHeight,
  menuExtra,
}: {
  links: NavItem[];
  surface?: "light" | "dark" | "pill" | "pill-light";
  action: React.ReactNode;
  logoHeight?: number;
  /** Shown under the links in the phone menu. */
  menuExtra?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const onDark = surface === "dark" || surface === "pill";
  const isPill = surface === "pill" || surface === "pill-light";

  useEffect(() => {
    if (!menuOpen) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setMenuOpen(false);
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  return (
    <div ref={root} className="relative">
      <div
        className={
          !isPill
            ? "relative flex items-center justify-between gap-3"
            : onDark
              ? "relative flex items-center justify-between gap-3 rounded-full border border-white/15 bg-tile-ink/95 px-4 py-2 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)] supports-[backdrop-filter]:bg-tile-ink/70 supports-[backdrop-filter]:backdrop-blur-xl sm:px-6 motion-safe:transition-colors motion-safe:duration-300"
              : "relative flex items-center justify-between gap-3 rounded-full border border-black/10 bg-plane/95 px-4 py-2 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.22)] supports-[backdrop-filter]:bg-plane/75 supports-[backdrop-filter]:backdrop-blur-xl sm:px-6 motion-safe:transition-colors motion-safe:duration-300"
        }
      >
        <div className="flex items-center">
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {links.map((link) => (
              <NavLink
                key={link.href}
                href={link.href}
                label={link.label}
                pathname={pathname}
                onDark={onDark}
              />
            ))}
          </nav>
          <MenuToggle
            open={menuOpen}
            onDark={onDark}
            onToggle={() => setMenuOpen((v) => !v)}
            className="lg:hidden"
          />
        </div>

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Link
            href="/"
            aria-label="Ekman home"
            className="pointer-events-auto inline-flex min-h-[44px] items-center"
          >
            <LogoLockup
              variant={onDark ? "white" : "black"}
              height={logoHeight ?? (isPill ? 24 : 28)}
            />
          </Link>
        </div>

        <div className="flex shrink-0 items-center">{action}</div>
      </div>

      <MobileMenu
        open={menuOpen}
        onDark={onDark}
        links={links}
        pathname={pathname}
        onNavigate={() => setMenuOpen(false)}
        extra={menuExtra}
      />
    </div>
  );
}

function MenuToggle({
  open,
  onDark,
  onToggle,
  className = "",
}: {
  open: boolean;
  onDark: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const bar = `absolute left-1/2 h-[1.5px] w-[18px] -translate-x-1/2 rounded-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out ${
    onDark ? "bg-white" : "bg-ink"
  }`;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={open ? "Close menu" : "Open menu"}
      className={`relative -ml-2 h-11 w-11 shrink-0 rounded-full ${className}`}
    >
      <span
        className={`${bar} ${open ? "top-1/2 -translate-y-1/2 rotate-45" : "top-[calc(50%-5px)] -translate-y-1/2"}`}
      />
      <span
        className={`${bar} top-1/2 -translate-y-1/2 motion-safe:transition-opacity ${open ? "scale-x-0 opacity-0" : "opacity-100"}`}
      />
      <span
        className={`${bar} ${open ? "top-1/2 -translate-y-1/2 -rotate-45" : "top-[calc(50%+5px)] -translate-y-1/2"}`}
      />
    </button>
  );
}

function MobileMenu({
  open,
  onDark,
  links,
  pathname,
  onNavigate,
  extra,
}: {
  open: boolean;
  onDark: boolean;
  links: NavItem[];
  pathname: string;
  onNavigate: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className={`absolute left-0 top-[calc(100%+12px)] z-50 w-56 origin-top-left rounded-3xl border p-2 shadow-[0_16px_44px_-14px_rgba(0,0,0,0.45)] lg:hidden motion-safe:transition-[opacity,transform,visibility] motion-safe:duration-200 motion-safe:ease-out ${
        onDark
          ? "border-white/15 bg-tile-ink/95 supports-[backdrop-filter]:bg-tile-ink/85 supports-[backdrop-filter]:backdrop-blur-xl"
          : "border-rule bg-surface"
      } ${open ? "visible scale-100 opacity-100" : "invisible scale-75 opacity-0"}`}
      aria-hidden={!open}
    >
      <nav aria-label="Mobile sections" className="flex flex-col">
        {links.map((link, i) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={onNavigate}
              tabIndex={open ? undefined : -1}
              style={{
                transitionDelay: open ? `${60 + i * 45}ms` : `${(links.length - 1 - i) * 35}ms`,
              }}
              className={`flex min-h-[44px] items-center rounded-2xl px-4 text-sm font-medium motion-safe:transition-[opacity,transform] motion-safe:duration-200 ${
                open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"
              } ${
                active
                  ? onDark
                    ? "bg-white/10 text-white"
                    : "bg-surface-raised text-ink"
                  : onDark
                    ? "text-white/70 hover:bg-white/10 hover:text-white"
                    : "text-ink-2 hover:bg-surface-raised hover:text-ink"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
      {extra && <div className="mt-2 border-t border-rule px-2 pt-2 md:hidden">{extra}</div>}
    </div>
  );
}

function NavLink({
  href,
  label,
  pathname,
  onDark = false,
}: {
  href: string;
  label: string;
  pathname: string;
  onDark?: boolean;
}) {
  const active = pathname === href;
  const base = "inline-flex min-h-[44px] items-center whitespace-nowrap text-sm font-medium transition-colors";

  if (active) {
    return (
      <Link href={href} className={`${base} ${onDark ? "text-white underline underline-offset-4" : "text-ink underline underline-offset-4"}`}>
        {label}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={`${base} ${onDark ? "text-white/70 hover:text-white" : "text-ink-2 hover:text-ink"}`}
    >
      {label}
    </Link>
  );
}
