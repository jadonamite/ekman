import { LogoDraw } from "@/components/site/logo";

/** The logo drawing itself while something is under way. `line` is how far it has got. */
export function Working({ line, title, note }: { line: number; title: string; note: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <LogoDraw line={line} className="h-40 w-40" />
      <div role="status" className="mt-12 min-h-24">
        <h2 id="receipt-title" key={title} className="opening-step text-xl font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mx-auto mt-2 max-w-72 text-balance text-sm leading-relaxed text-ink-2">{note}</p>
      </div>
    </div>
  );
}
