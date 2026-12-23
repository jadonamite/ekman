import type { Calendar } from "./types.ts";

/** The fund day that contains `t`. */
export function fundDay(c: Calendar, t: number): number {
  return Math.floor((t - c.epoch) / c.daySecs);
}

export function dayStart(c: Calendar, day: number): number {
  return c.epoch + day * c.daySecs;
}

export function isOpenDay(c: Calendar, day: number): boolean {
  return (c.closedMask & (1 << (((day % 7) + 7) % 7))) === 0;
}

function openDayFrom(c: Calendar, day: number): number {
  for (let d = day; d < day + 7; d += 1) if (isOpenDay(c, d)) return d;
  return day;
}

/** The day an order placed at `at` deals on. */
export function dealingDay(c: Calendar, at: number): number {
  const day = fundDay(c, at);
  const beforeCutoff = at < dayStart(c, day) + c.cutoffSecs;
  return openDayFrom(c, beforeCutoff ? day : day + 1);
}

/** When an order placed at `at` settles. */
export function settlementFor(c: Calendar, at: number): number {
  let day = dealingDay(c, at);
  for (let i = 0; i < c.settleDays; i += 1) day = openDayFrom(c, day + 1);
  return dayStart(c, day);
}

/** The first cut-off strictly after `at`. */
export function nextCutoff(c: Calendar, at: number): number {
  return dayStart(c, dealingDay(c, at)) + c.cutoffSecs;
}
