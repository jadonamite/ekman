import { STORY } from "@/lib/hero-story";

const TRACK_DOTS = 9;

/* The dot rests at the arrival end; it only travels when motion is welcome. */
const TRAVEL = `
.settles-dot { transform: translateX(100%); }
@media (prefers-reduced-motion: no-preference) {
  .settles-dot { animation: settles-travel 9s linear infinite; }
}
@keyframes settles-travel {
  0% { transform: translateX(0); opacity: 0; }
  5%, 18% { transform: translateX(0); opacity: 1; animation-timing-function: ease-in-out; }
  78%, 95% { transform: translateX(100%); opacity: 1; }
  100% { transform: translateX(100%); opacity: 0; }
}`;

/** The part of the fund ordered back, on its way from the order day to the day it lands as cash. */
export function SettlesTile() {
  const { amount, ordered, arrives } = STORY.returning;
  return (
    <>
      <div className="mb-auto hidden pt-3 lg:block">
        <style>{TRAVEL}</style>
        <div className="relative flex h-3 items-center justify-between px-1">
          {Array.from({ length: TRACK_DOTS }, (_, i) => (
            <span key={i} className="size-1 rounded-full bg-tile-ink opacity-40" />
          ))}
          <div className="settles-dot absolute inset-y-0 left-0 right-3">
            <span className="block size-3 rounded-full bg-tile-ink" />
          </div>
        </div>
        <div className="mt-1 flex justify-between text-xs leading-4">
          <span>{ordered}</span>
          <span>{arrives}</span>
        </div>
      </div>
      <p className="tnum whitespace-nowrap font-mono text-base leading-5 lg:text-xl lg:leading-6">1 day</p>
      <p className="tnum hidden text-xs leading-4 lg:block">{amount.toLocaleString("en-US")} back as cash</p>
    </>
  );
}
