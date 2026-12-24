"use client";

import { PillButton } from "@/components/kit/PillButton";
import { Modal } from "@/components/site/modal";
import type { Failure } from "@/lib/failure";
import type { Owner, Stage } from "@/lib/owner";
import { FailureFoot } from "./failure-foot";
import { DoneReceipt, FailedReceipt } from "./receipt";
import { Working } from "./working";
import "./opening.css";

export type Progress =
  | { state: Stage }
  | { state: "done"; hash: string; at: number }
  | { state: "failed"; failure: Failure; at: number };

/** What the receipt says about an action. */
export interface ActionText {
  done: string;
  note: string;
  failed: string;
  /** What a failure left as it was. */
  unchanged?: string;
  fields: [label: string, value: string][];
}

const STAGES: Record<Stage, { title: string; note: string }> = {
  signing: { title: "Waiting for Varial", note: "Varial will open its own window. Approve the request there to continue." },
  sending: { title: "Sending it to Stellar", note: "" },
  checking: { title: "Checking that it went through", note: "We lost the response while waiting for confirmation. This can take up to two minutes." },
};

export function ActionDialog({
  progress,
  text,
  owner,
  shown,
  onClose,
  onRetry,
  onCheck,
}: {
  progress: Progress;
  text: ActionText;
  owner: Owner | null;
  shown: boolean;
  onClose: () => void;
  onRetry: () => void;
  onCheck: () => void;
}) {
  const settled = progress.state === "done" || progress.state === "failed";
  return (
    <Modal
      shown={shown}
      onClose={onClose}
      labelledBy="receipt-title"
      focusFoot={settled}
      foot={
        progress.state === "done" ? (
          <PillButton chip={false} onClick={onClose}>
            Done
          </PillButton>
        ) : progress.state === "failed" ? (
          <FailureFoot failure={progress.failure} onRetry={onRetry} onCheck={onCheck} onClose={onClose} />
        ) : null
      }
    >
      {progress.state === "done" ? (
        <DoneReceipt title={text.done} note={text.note} fields={text.fields} hash={progress.hash} at={progress.at} owner={owner} />
      ) : progress.state === "failed" ? (
        <FailedReceipt
          why={progress.failure.why}
          title={progress.failure.check ? "Not confirmed yet" : text.failed}
          reason={progress.failure.message}
          fields={text.fields}
          outcome={progress.failure.check ? "The result is not known. Check again before repeating the action." : (text.unchanged ?? "Nothing was changed.")}
          at={progress.at}
        />
      ) : (
        <Working {...STAGES[progress.state]} />
      )}
    </Modal>
  );
}
