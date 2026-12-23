import { DotField } from "@/components/dots/dot-field";
import type { Dot } from "@/lib/dots";
import { STORY } from "@/lib/hero-story";

const TICK = [
  "00000000000",
  "00000000010",
  "00000000100",
  "00100001000",
  "00010010000",
  "00001100000",
  "00000000000",
];
const DOTS: Dot[] = TICK.flatMap((row) => [...row].map((on) => (on === "1" ? "ink" : null)));

/** The last payout, marked as paid with a tick in dots. On desktop the tick takes the height the text leaves. */
export function PaidTile() {
  const { amount, name, at } = STORY.paid;
  return (
    <>
      <DotField cols={TICK[0].length} rows={TICK.length} dots={DOTS} className="max-w-11 lg:max-w-[clamp(32px,18vw-182px,72px)]" />
      <p className="mt-1 font-mono text-xs font-medium leading-4 tnum lg:mt-2 lg:text-xl lg:leading-6">
        {amount.toLocaleString("en-US")}
      </p>
      <div className="hidden text-xs leading-4 lg:block">
        <p>{name}</p>
        <p className="whitespace-nowrap opacity-70">{at}, on time</p>
      </div>
    </>
  );
}
