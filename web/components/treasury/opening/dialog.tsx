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
  "The fund is approving it",
  "Adding 250,000 test dollars",
  "Almost there",
];

export type Opening =
  | { state: "wallet" }
  | { state: "working"; step: number; slow: boolean; waitingFor: Waiting | null }
  | { state: "checking" }
  | { state: "opened"; opened: Opened }
  | { state: "failed"; failure: Failure; step: string | null; at: number };

const WAITING: Record<Waiting, string> = {
  offline: "This device is offline. We carry on when it reconnects, so keep this open.",
  service: "Our service has not answered yet. We are asking again, so keep this open.",
  testnet: "Stellar's testnet is not answering. We are asking again, so keep this open.",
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
          title={opening.failure.check ? "Not confirmed yet" : "Not opened"}
          reason={opening.failure.message}
          fields={opening.step ? [["Stopped at", opening.step]] : []}
          outcome={opening.failure.check ? "Not known. Check again before you open another." : "No treasury was opened for you."}
          at={opening.at}
        />
      ) : opening.state === "wallet" ? (
        <Working line={-1} title="Waiting for Varial" note="Varial opens its own window. Approve the request there to continue." />
      ) : opening.state === "checking" ? (
        <Working line={2} title="Looking for your treasury" note="" />
      ) : (
        <Working
          line={opening.step}
          title={STEPS[opening.step]}
          note={
            opening.waitingFor
              ? WAITING[opening.waitingFor]
              : opening.slow
                ? "Testnet is slow right now. This is still going, so keep it open."
                : ""
          }
        />
      )}
    </Modal>
  );
}
