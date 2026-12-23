"use client";

import { useEffect, useRef, useState } from "react";
import { PillLink } from "@/components/kit/PillButton";
import { NavBar, type NavItem } from "./nav-bar";

const PILL_BAND_PX = 64;

const LINKS: NavItem[] = [
  { href: "/#what", label: "What it does" },
  { href: "/#timing", label: "Timing" },
  { href: "/#rules", label: "Fund rules" },
  { href: "/treasury", label: "Treasury" },
];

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
    const light = document.querySelector(".act-light");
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
          <NavBar
            links={LINKS}
            surface="light"
            action={
              <span className="hidden sm:block"><PillLink href="/treasury" chip={false}>Open the treasury</PillLink></span>
            }
          />
        </div>
      </header>

      <div ref={sentinel} aria-hidden className="h-0 w-full" />

      {revealed && (
        <div className="fixed inset-x-0 top-3 z-40 px-4 sm:top-4 sm:px-6">
          <div className={`mx-auto w-full max-w-7xl ${overLight ? "act-light bg-transparent" : "act-dark"}`}>
            <NavBar
              links={LINKS}
              surface={overLight ? "pill-light" : "pill"}
              action={
                <span className="hidden sm:block"><PillLink href="/treasury" chip={false}>Open the treasury</PillLink></span>
              }
            />
          </div>
        </div>
      )}
    </>
  );
}
