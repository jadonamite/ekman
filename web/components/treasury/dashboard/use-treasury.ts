"use client";

import { useCallback, useEffect, useState } from "react";
import { readWallet, useOwner } from "@/lib/owner";
import type { TreasurySnapshot } from "@/lib/types";

const POLL_MS = 15_000;
const OWNED_POLL_MS = 6_000;
const PANELS = ["overview", "payouts", "openOrders", "history"] as const;

/**
 * The live copy of a treasury: polls the API while the tab is visible, keeps the last good figures
 * when a read fails, and reads the owner's wallet balance.
 */
export function useTreasury(initial: TreasurySnapshot, scenario: string | null) {
  const [snap, setSnap] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const [wallet, setWallet] = useState<string | null | undefined>(undefined);
  const saved = useOwner();
  /** Set when this browser holds the key, or knows the wallet, of the treasury on the page. */
  const owner = snap.owner && saved?.treasury === snap.treasury && saved?.address === snap.owner ? saved : null;
  const live = snap.source === "local" || snap.source === "testnet";

  const ownerAddress = owner?.address ?? null;
  const refresh = useCallback(async () => {
    setRefreshing(true);
    // An unanswered read keeps the last balance on screen.
    if (ownerAddress) void readWallet(ownerAddress).then((cash) => cash !== undefined && setWallet(cash));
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
  }, [scenario, initial.owner, initial.treasury, ownerAddress]);

  useEffect(() => {
    if (ownerAddress) void readWallet(ownerAddress).then((cash) => cash !== undefined && setWallet(cash));
  }, [ownerAddress]);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, initial.owner ? OWNED_POLL_MS : POLL_MS);
    return () => clearInterval(timer);
  }, [live, refresh, initial.owner]);

  return { snap, saved, owner, wallet, refreshing, stale, refresh };
}
