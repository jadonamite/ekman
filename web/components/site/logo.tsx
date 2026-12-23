/** The mark: a current that turns and shortens with depth, beside the wordmark. */
export function LogoLockup({ variant = "white", height = 24 }: { variant?: "black" | "white"; height?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 ${variant === "white" ? "text-ink" : "text-[#0a0a0a]"}`}>
      <svg width={height} height={height} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M5 23 24 17M5 23 17.5 9.5M5 23 7.5 11" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      <span className="font-semibold tracking-[-0.03em]" style={{ fontSize: Math.round(height * 0.8), lineHeight: 1 }}>
        Ekman
      </span>
    </span>
  );
}
