"use client";

import { useEffect, useRef, useState } from "react";
import { PillButton } from "@/components/kit/PillButton";
import { shortAddress } from "@/lib/format";
import { forgetOwner, useOwner } from "@/lib/owner";
import { LogoDraw } from "./logo";
import { Modal } from "./modal";
import "./wallet-bar.css";

const COPIED_MS = 1_600;

/** Copies an address. `said` is what to show for a moment afterwards. */
function useCopy(address: string) {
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

  return { said, copy };
}

/** An address, shortened. Pressing it copies the whole of it. */
export function Address({ address, whose = "your", label }: { address: string; whose?: string; label?: string }) {
  const { said, copy } = useCopy(address);
  return (
    <button type="button" className="wallet-address" onClick={copy} title={address} aria-label={`Copy ${whose} address ${address}`}>
      <span className="min-w-28 justify-center" aria-live="polite">
        {said || label || shortAddress(address, 4)}
      </span>
    </button>
  );
}

/** Forgets the owner and starts again from the page that connects a wallet. */
function disconnect() {
  forgetOwner();
  location.assign("/treasury");
}

/** The connected account. Opens a menu to copy the address or disconnect. */
function Account({ address }: { address: string }) {
  const { said, copy } = useCopy(address);
  const keyIsHere = Boolean(useOwner()?.secret);
  const [open, setOpen] = useState(false);
  const [warned, setWarned] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function leave() {
    if (!keyIsHere) return disconnect();
    setOpen(false);
    setWarned(true);
  }

  const stay = () => {
    setWarned(false);
    trigger.current?.focus();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        className="wallet-address"
        title={address}
        aria-expanded={open}
        aria-label={`Your address ${address}`}
        onClick={() => setOpen(!open)}
      >
        <span className="wallet-account min-w-28 justify-center">
          {shortAddress(address, 4)}
          <svg viewBox="0 0 256 256" width="12" height="12" fill="currentColor" aria-hidden="true">
            <path d="M216.49,104.49l-80,80a12,12,0,0,1-17,0l-80-80a12,12,0,0,1,17-17L128,159l71.51-71.52a12,12,0,0,1,17,17Z" />
          </svg>
        </span>
      </button>
      {open && (
        <div className="wallet-menu">
          <button type="button" onClick={copy}>
            <span aria-live="polite">{said || "Copy address"}</span>
          </button>
          <button type="button" onClick={leave}>
            Disconnect wallet
          </button>
        </div>
      )}
      <Modal
        shown={warned}
        onClose={stay}
        labelledBy="disconnect-title"
        foot={
          <div className="flex flex-wrap justify-center gap-3">
            <PillButton chip={false} onClick={stay}>
              Stay connected
            </PillButton>
            <PillButton chip={false} variant="ghost" onClick={disconnect}>
              Disconnect anyway
            </PillButton>
          </div>
        }
      >
        {warned && (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <LogoDraw className="h-40 w-40" />
            <h2 id="disconnect-title" className="mt-12 text-balance text-xl font-semibold tracking-tight">
              You will lose control of this treasury
            </h2>
            <p className="mx-auto mt-2 max-w-72 text-balance text-sm leading-relaxed text-ink-2">
              You opened it without a wallet, so its key is saved only in this browser. Disconnecting deletes the key, and
              it can&apos;t be recovered.
            </p>
          </div>
        )}
      </Modal>
    </div>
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
      {address && <Account address={address} />}
      <div className="hidden md:block">
        <NetworkToggle />
      </div>
    </div>
  );
}
