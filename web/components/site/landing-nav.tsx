"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PillLink } from "@/components/kit/PillButton";
import { LogoLockup } from "./logo";

const PILL_BAND_PX = 64;

type Surface = "top" | "light" | "dark";

const PILL =
  "rounded-full border px-4 py-2 supports-[backdrop-filter]:backdrop-blur-xl sm:px-6 motion-safe:transition-colors motion-safe:duration-300";
const SURFACE: Record<Surface, string> = {
  top: "",
  light: `${PILL} border-black/10 bg-[rgb(242_242_241/0.95)] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.22)] supports-[backdrop-filter]:bg-[rgb(242_242_241/0.8)]`,
  dark: `${PILL} border-white/15 bg-[rgb(20_20_19/0.95)] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)] supports-[backdrop-filter]:bg-[rgb(20_20_19/0.85)]`,
};

/** The logo on the left and the two buttons on the right. Narrow phones keep the main button only. */
function Bar({ surface }: { surface: Surface }) {
  return (
    <nav aria-label="Primary" className={`flex items-center justify-between gap-3 ${SURFACE[surface]}`}>
      <Link href="/" aria-label="Ekman home" className="inline-flex min-h-[44px] items-center">
        <LogoLockup variant={surface === "dark" ? "white" : "black"} height={surface === "top" ? 28 : 24} />
      </Link>
      <div className="flex items-center gap-3">
        <span className="hidden min-[480px]:block">
          <PillLink href="/#what" variant="ghost" chip={false}>
            How it works
          </PillLink>
        </span>
        <PillLink href="/treasury" chip={false}>
          Open a treasury
        </PillLink>
      </div>
    </nav>
  );
}

export function LandingNav() {
  const [revealed, setRevealed] = useState(false);
  const [overLight, setOverLight] = useState(true);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;

    const observer = new IntersectionObserver(([entry]) => setRevealed(!entry.isIntersecting), {
      threshold: 0,
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const light = sentinel.current?.closest(".act-light");
    if (!light) return;

    const observer = new IntersectionObserver(([entry]) => setOverLight(entry.isIntersecting), {
      rootMargin: `-${PILL_BAND_PX}px 0px 0px 0px`,
      threshold: 0,
    });

    observer.observe(light);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <header className="relative z-20 w-full">
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
          <Bar surface="top" />
        </div>
      </header>

      <div ref={sentinel} aria-hidden className="h-0 w-full" />

      {revealed && (
        <div className="fixed inset-x-0 top-3 z-40 px-4 sm:top-4 sm:px-6">
          <div className={`mx-auto w-full max-w-7xl ${overLight ? "act-light !bg-transparent" : "act-dark"}`}>
            <Bar surface={overLight ? "light" : "dark"} />
          </div>
        </div>
      )}
    </>
  );
}
