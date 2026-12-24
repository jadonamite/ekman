"use client";

import { PillButton } from "@/components/kit/PillButton";
import { Modal } from "@/components/site/modal";
import type { Failure } from "@/lib/failure";
import type { Opened, Waiting } from "@/lib/owner";
import { FailureFoot } from "./failure-foot";
import { FailedReceipt, OpenedReceipt } from "./receipt";
import { Working } from "./working";
import "./opening.css";

export const STEPS = [
  "Creating your treasury on Stellar",
  "Waiting for the fund's approval",
  "Adding 250,000 test USDC",
  "Almost there",
];

export type Opening =
  | { state: "wallet" }
  | { state: "working"; step: number; slow: boolean; waitingFor: Waiting | null }
  | { state: "checking" }
  | { state: "opened"; opened: Opened }
  | { state: "failed"; failure: Failure; step: string | null; at: number };

const WAITING: Record<Waiting, string> = {
  offline: "This device is offline. We'll continue when it reconnects, so keep this page open.",
  service: "Our service hasn't responded yet. We're checking again, so keep this page open.",
  testnet: "Stellar's testnet hasn't responded yet. We're checking again, so keep this page open.",
};

export function OpeningDialog({
  opening,
  shown,
  onClose,
  onRetry,
  onCheck,
  onEnter,
}: {
  opening: Opening;
  shown: boolean;
  onClose: () => void;
  onRetry: () => void;
  onCheck: () => void;
  onEnter: () => void;
}) {
  const settled = opening.state === "opened" || opening.state === "failed";
  return (
    <Modal
      shown={shown}
      onClose={onClose}
      labelledBy="receipt-title"
      focusFoot={settled}
      foot={
        opening.state === "opened" ? (
          <PillButton onClick={onEnter}>Go to your treasury</PillButton>
        ) : opening.state === "failed" ? (
          <FailureFoot failure={opening.failure} onRetry={onRetry} onCheck={onCheck} onClose={onClose} />
        ) : null
      }
    >
      {opening.state === "opened" ? (
        <OpenedReceipt opened={opening.opened} onTorn={onEnter} />
      ) : opening.state === "failed" ? (
        <FailedReceipt
          why={opening.failure.why}
          title={opening.failure.check ? "Not confirmed yet" : "Treasury not opened"}
          reason={opening.failure.message}
          fields={opening.step ? [["Stopped at", opening.step]] : []}
          outcome={opening.failure.check ? "Not known. Check again before trying to open another treasury." : "No treasury was opened for you."}
          at={opening.at}
        />
      ) : opening.state === "wallet" ? (
        <Working title="Waiting for Varial" note="Varial will open its own window. Approve the request there to continue." />
      ) : opening.state === "checking" ? (
        <Working title="Looking for your treasury" note="" />
      ) : (
        <Working
          title={STEPS[opening.step]}
          note={
            opening.waitingFor
              ? WAITING[opening.waitingFor]
              : opening.slow
                ? "Stellar's testnet is taking longer than usual to respond. We're still waiting, so keep this page open."
                : ""
          }
        />
      )}
    </Modal>
  );
}
