"use client";

import { useEffect, useState } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { shortAddress } from "@/lib/format";
import { LogoDraw } from "./logo";
import { Modal } from "./modal";
import "./wallet-bar.css";

const COPIED_MS = 1_600;

/** An address, shortened. Pressing it copies the whole of it. */
export function Address({ address, whose = "your" }: { address: string; whose?: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), COPIED_MS);
    return () => clearTimeout(timer);
  }, [said]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setSaid("Copied");
    } catch {
      setSaid("Not copied");
    }
  }

  return (
    <button type="button" className="wallet-address" onClick={copy} title={address} aria-label={`Copy ${whose} address ${address}`}>
      <span className="min-w-28 justify-center" aria-live="polite">
        {said || shortAddress(address, 4)}
      </span>
    </button>
  );
}

/** Testnet and Mainnet. Mainnet explains that it is not open yet. */
export function NetworkToggle() {
  const [asked, setAsked] = useState(false);
  const stay = () => setAsked(false);
  return (
    <>
      <div className="net" role="group" aria-label="Network">
        <button type="button" aria-pressed={!asked} onClick={stay}>
          Testnet
        </button>
        <button type="button" aria-pressed={asked} aria-haspopup="dialog" onClick={() => setAsked(true)}>
          Mainnet
        </button>
      </div>
      <Modal
        shown={asked}
        onClose={stay}
        labelledBy="mainnet-title"
        foot={
          <PillButton chip={false} onClick={stay}>
            Stay on testnet
          </PillButton>
        }
      >
        {asked && (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <LogoDraw className="h-40 w-40" />
            <h2 id="mainnet-title" className="mt-12 text-xl font-semibold tracking-tight">
              Mainnet is coming soon
            </h2>
            <p className="mx-auto mt-2 max-w-72 text-balance text-sm leading-relaxed text-ink-2">
              You&apos;re currently on testnet, so no real money moves here.
            </p>
          </div>
        )}
      </Modal>
    </>
  );
}

/** The account and network, side by side. On phones the network moves into the menu. */
export function WalletBar({ address }: { address: string | null }) {
  return (
    <div className="flex items-center gap-2">
      {address && <Address address={address} />}
      <div className="hidden md:block">
        <NetworkToggle />
      </div>
    </div>
  );
}
