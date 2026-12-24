import "./logo.css";

/** The mark's lines, longest first. All three start at the same point. */
const LINES = ["M5 23 24 17", "M5 23 17.5 9.5", "M5 23 7.5 11"];

/** The mark: a current that turns and shortens with depth, beside the wordmark. */
export function LogoLockup({ variant = "white", height = 24 }: { variant?: "black" | "white"; height?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 ${variant === "white" ? "text-ink" : "text-[#0a0a0a]"}`}>
      <svg width={height} height={height} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d={LINES.join("")} stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      <span className="font-semibold tracking-[-0.03em]" style={{ fontSize: Math.round(height * 0.8), lineHeight: 1 }}>
        Ekman
      </span>
    </span>
  );
}

/**
 * The mark drawing itself. With `line` it draws up to that line and keeps it moving, and past the
 * last line the whole mark turns once and settles. Without `line` it draws once, quickly.
 */
export function LogoDraw({ line, className = "" }: { line?: number; className?: string }) {
  const state = (i: number) => (line === undefined ? "quick" : i < line ? "drawn" : i === line ? "drawing" : "waiting");
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`logo-draw ${line !== undefined && line >= LINES.length ? "logo-draw-turn" : ""} ${className}`}
    >
      <path className="logo-guide" d={LINES.join("")} />
      {LINES.map((d, i) => (
        <g key={d} data-state={state(i)} style={{ "--i": i } as React.CSSProperties}>
          <path className="logo-line" d={d} pathLength={1} />
          <path className="logo-current" d={d} pathLength={1} />
        </g>
      ))}
    </svg>
  );
}
