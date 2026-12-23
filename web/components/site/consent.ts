"use client";

import { useCallback, useEffect, useState } from "react";

import { CONSENT_KEY } from "@/lib/consent-key";
export type ConsentChoice = "accepted" | "essential-only";

const listeners = new Set<(c: ConsentChoice | null) => void>();

function read(): ConsentChoice | null {
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "accepted" || v === "essential-only" ? v : null;
  } catch {
    return null;
  }
}

export function useConsent() {
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setChoice(read());
    setReady(true);
    const fn = (c: ConsentChoice | null) => setChoice(c);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  const decide = useCallback((next: ConsentChoice) => {
    try {
      window.localStorage.setItem(CONSENT_KEY, next);
    } catch {
      // Session choice still holds if storage is unavailable.
    }
    listeners.forEach((fn) => fn(next));
  }, []);

  return { choice, ready, decide };
}
