export function AppFooter() {
  return (
    <footer className="border-t border-rule bg-plane">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-ink-3">Stellar testnet. The fund and the dollar are stand-ins with no value.</p>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-3">© {new Date().getFullYear()} NAMITE STUDIOS</p>
      </div>
    </footer>
  );
}
