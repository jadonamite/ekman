/** Five tiles scattered around the headline: what the treasury holds and the fund's clock. */
export function HeroTiles() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <Tile n={1} ground="bg-tile-ink text-white" label="Cash">
        <svg viewBox="0 0 64 24" className="w-full" fill="none" stroke="var(--cash)" strokeWidth="3" strokeLinecap="round">
          <path d="M2,5H8C18,5 14,19 24,19H28C38,19 34,8 44,8S50,18 62,18" />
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
