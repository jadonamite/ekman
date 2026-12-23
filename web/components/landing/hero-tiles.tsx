import { CashTile } from "./hero/cash";
import { CutoffTile } from "./hero/cutoff";
import { PaidTile } from "./hero/paid";
import { PayrollTile } from "./hero/payroll";
import { SettlesTile } from "./hero/settles";
import { SharesTile } from "./hero/shares";

/** Six tiles around the headline that follow one example treasury, from its cash to a paid payout. */
export function HeroTiles() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <Tile n={1} ground="bg-tile-ink text-white" label="Cash">
        <CashTile />
      </Tile>
      <Tile n={2} ground="bg-tile-bone text-tile-ink" label="Payroll">
        <PayrollTile />
      </Tile>
      <Tile n={3} ground="bg-tile-ink text-white" label="Paid">
        <PaidTile />
      </Tile>
      <Tile n={4} ground="bg-tile-ink text-white" label="Cut-off">
        <CutoffTile />
      </Tile>
      <Tile n={5} ground="bg-tile-bone text-tile-ink" label="Settles">
        <SettlesTile />
      </Tile>
      <Tile n={6} ground="bg-shares text-tile-ink" label="Shares">
        <SharesTile />
      </Tile>
    </div>
  );
}

function Tile({ n, ground, label, children }: { n: number; ground: string; label: string; children: React.ReactNode }) {
  return (
    <div data-tile={label} className={`hero-tile hero-tile-${n} flex flex-col p-3 lg:p-4 ${ground}`}>
      <p className="text-xs font-medium leading-4 opacity-70 lg:text-sm lg:leading-5">{label}</p>
      <div className="flex min-h-0 flex-1 flex-col justify-end">{children}</div>
    </div>
  );
}
