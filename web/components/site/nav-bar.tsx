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
  action,
  menuExtra,
}: {
  links: NavItem[];
  action: React.ReactNode;
  /** Shown under the links in the phone menu. */
  menuExtra?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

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
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex items-center">
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {links.map((link) => (
              <NavLink
                key={link.href}
                href={link.href}
                label={link.label}
                pathname={pathname}
              />
            ))}
          </nav>
          <MenuToggle
            open={menuOpen}
            onToggle={() => setMenuOpen((v) => !v)}
            className={links.length > 0 ? "lg:hidden" : "md:hidden"}
          />
        </div>

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center max-[359px]:justify-start max-[359px]:pl-10">
          <Link
            href="/"
            aria-label="Ekman home"
            className="pointer-events-auto inline-flex min-h-[44px] items-center"
          >
            <LogoLockup variant="white" height={24} />
          </Link>
        </div>

        <div className="flex shrink-0 items-center">{action}</div>
      </div>

      <MobileMenu
        open={menuOpen}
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
  onToggle,
  className = "",
}: {
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const bar = `absolute left-1/2 h-[1.5px] w-[18px] -translate-x-1/2 rounded-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out bg-white`;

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
  links,
  pathname,
  onNavigate,
  extra,
}: {
  open: boolean;
  links: NavItem[];
  pathname: string;
  onNavigate: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className={`absolute left-0 top-[calc(100%+12px)] z-50 w-56 origin-top-left rounded-3xl border p-2 shadow-[0_16px_44px_-14px_rgba(0,0,0,0.45)] lg:hidden motion-safe:transition-[opacity,transform,visibility] motion-safe:duration-200 motion-safe:ease-out border-white/15 bg-[rgb(20_20_19/0.95)] supports-[backdrop-filter]:backdrop-blur-xl ${open ? "visible scale-100 opacity-100" : "invisible scale-75 opacity-0"}`}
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
                active ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
      {extra && <div className={`px-2 md:hidden ${links.length > 0 ? "mt-2 border-t border-rule pt-2" : ""}`}>{extra}</div>}
    </div>
  );
}

function NavLink({
  href,
  label,
  pathname,
}: {
  href: string;
  label: string;
  pathname: string;
}) {
  const active = pathname === href;
  const base = "inline-flex min-h-[44px] items-center whitespace-nowrap text-sm font-medium transition-colors";

  if (active) {
    return (
      <Link href={href} className={`${base} text-white underline underline-offset-4`}>
        {label}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={`${base} text-white/70 hover:text-white`}
    >
      {label}
    </Link>
  );
}
