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

/** The mark drawing itself line by line: once, or over and over with `loop` while something loads. */
export function LogoDraw({ loop = false, className = "" }: { loop?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={`logo-draw ${loop ? "logo-draw-loop" : ""} ${className}`}>
      <path className="logo-guide" d={LINES.join("")} />
      {LINES.map((d, i) => (
        <path key={d} className="logo-line" d={d} pathLength={1} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </svg>
  );
}
