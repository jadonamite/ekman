const CASH_DOTS = [4, 4, 3, 1, 1, 1, 3, 3, 2, 1, 1, 1];

/** Five tiles scattered around the headline: what the treasury holds and the fund's clock. */
export function HeroTiles() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <Tile n={1} ground="bg-tile-ink text-white" label="Cash">
        <svg viewBox="0 0 72 24" className="w-full" fill="var(--cash)">
          {CASH_DOTS.flatMap((height, c) =>
            Array.from({ length: 4 }, (_, r) => (
              <circle key={`${c}-${r}`} cx={3 + c * 6} cy={21 - r * 6} r={2.2} opacity={r < height ? 1 : 0.14} />
            ))
          )}
        </svg>
      </Tile>
      <Tile n={2} ground="bg-tile-ink text-white" label="Cut-off">
        <p className="font-mono text-sm font-medium lg:text-xl">3:00 PM</p>
      </Tile>
      <Tile n={3} ground="bg-tile-bone text-tile-ink" label="Payroll">
        <p className="font-mono text-sm font-medium tnum lg:text-xl">22,000</p>
        <p className="mt-1 hidden text-xs opacity-70 lg:block">due Friday</p>
      </Tile>
      <Tile n={4} ground="bg-tile-ink text-white" label="Settles">
        <p className="font-mono text-sm font-medium lg:text-lg">1 day</p>
      </Tile>
      <Tile n={5} ground="bg-shares text-tile-ink" label="Shares">
        <p className="font-mono text-base font-medium tnum lg:text-3xl">42,000</p>
        <p className="mt-1 hidden text-xs opacity-70 lg:block">in the fund</p>
      </Tile>
    </div>
  );
}

function Tile({ n, ground, label, children }: { n: number; ground: string; label: string; children: React.ReactNode }) {
  return (
    <div className={`hero-tile hero-tile-${n} flex flex-col justify-between p-3 lg:p-4 ${ground}`}>
      <p className="text-xs font-medium opacity-70 lg:text-sm">{label}</p>
      <div>{children}</div>
    </div>
  );
}
