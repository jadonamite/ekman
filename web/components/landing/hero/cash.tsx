import { DotField } from "@/components/dots/dot-field";
import { DotText } from "@/components/dots/dot-text";
import { money } from "@/components/dots/money";
import { dotsFor, type Dot } from "@/lib/dots";
import { STORY } from "@/lib/hero-story";

const DOT_WORTH = 1_000;
const ROWS = 2;
const FIELD = payoutGroups(STORY.payouts.map((p) => dotsFor(p.amount, DOT_WORTH)));

/** One block of cash dots per payout, filled column by column, with an empty column between blocks. */
function payoutGroups(counts: number[]): { cols: number; dots: Dot[] } {
  const columns = counts.flatMap((count, i) => {
    const block = Array.from({ length: Math.ceil(count / ROWS) }, (_, c) =>
      Array.from({ length: ROWS }, (_, r): Dot => (c * ROWS + r < count ? "cash" : undefined)),
    );
    return i === 0 ? block : [Array<Dot>(ROWS).fill(undefined), ...block];
  });
  return { cols: columns.length, dots: Array.from({ length: ROWS }, (_, r) => columns.map((c) => c[r])).flat() };
}

/** The cash held, and the payouts it is held for. */
export function CashTile() {
  return (
    <>
      <DotText text={money(STORY.cash)} minCols={0} tone="tile-bone" />
      <div className="hidden pt-2 lg:block">
        <DotField cols={FIELD.cols} rows={ROWS} dots={FIELD.dots} motion="fall" />
        <p className="pt-2 text-xs leading-4">Covers the next {STORY.payouts.length} payouts</p>
        <p className="hidden text-xs leading-4 opacity-70 xl:block">1 dot = {money(DOT_WORTH)}</p>
      </div>
    </>
  );
}
