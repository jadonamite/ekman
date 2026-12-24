import type { ReactNode } from "react";
import { NavBar } from "./nav-bar";
import { NetworkToggle, WalletBar } from "./wallet-bar";

/** The page that holds a treasury's balance, orders and history, next to its dashboard at `base`. */
export const balancePath = (base: string) => `${base}/balance`;

/** The bar on every page of the app. `base` is the dashboard to link to, once there is a treasury. */
export function AppHeader({ address, base }: { address: string | null; base: string | null }): ReactNode {
  const links = base
    ? [
        { href: base, label: "Dashboard" },
        { href: balancePath(base), label: "Treasury" },
      ]
    : [];
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-plane">
      <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
        <NavBar links={links} action={<WalletBar address={address} />} menuExtra={<NetworkToggle />} />
      </div>
    </header>
  );
}
