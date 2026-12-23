export function LastUpdated({ date }: { date: string }) {
  return (
    <p className="!mt-4 font-mono !text-xs uppercase tracking-[0.16em] !text-ink-3">
      Last updated {date}. Not yet reviewed by a lawyer.
    </p>
  );
}
