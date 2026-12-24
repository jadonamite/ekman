import type { ReactNode } from "react";
import { NavBar } from "./nav-bar";
import { NetworkToggle, WalletBar } from "./wallet-bar";

/** The bar on every page of the app. `treasury` is the visitor's own, once they have one. */
export function AppHeader({ address, treasury }: { address: string | null; treasury: string | null }): ReactNode {
  const links = [
    { href: "/", label: "Overview" },
    { href: treasury ? `/treasury/${treasury}` : "/treasury", label: "Treasury" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-plane">
      <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
        <NavBar links={links} surface="dark" logoHeight={24} action={<WalletBar address={address} />} menuExtra={<NetworkToggle />} />
      </div>
    </header>
  );
}
