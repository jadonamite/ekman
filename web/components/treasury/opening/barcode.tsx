import { code128 } from "@/lib/code128";

/** Blank modules on each side, which scanners need. */
const QUIET = 10;

/** A scannable barcode whose bars rise from left to right. */
export function Barcode({ text }: { text: string }) {
  const { bars, width } = code128(text);
  return (
    <svg viewBox={`${-QUIET} 0 ${width + QUIET * 2} 40`} preserveAspectRatio="none" aria-hidden="true" className="barcode">
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} width={bar.width} height="40" style={{ "--at": bar.x / width } as React.CSSProperties} />
      ))}
    </svg>
  );
}
