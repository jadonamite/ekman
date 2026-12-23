"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** The visitor's time zone, or UTC on the server and for sample data. */
export function useZone(fixed: boolean): string {
  const zone = useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    () => "UTC"
  );
  return fixed ? "UTC" : zone;
}
