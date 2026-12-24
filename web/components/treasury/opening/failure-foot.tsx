"use client";

import { PillButton, PillLink } from "@/components/kit/PillButton";
import { ReloadButton } from "@/components/site/reload-button";
import type { Failure } from "@/lib/failure";

const VARIAL_URL = "https://varialwallet.com/";

/** The way on from a failure. Trying again is offered only when nothing can have happened yet. */
export function FailureFoot({ failure, onRetry, onCheck, onClose }: { failure: Failure; onRetry: () => void; onCheck: () => void; onClose: () => void }) {
  if (failure.check) {
    return (
      <PillButton chip={false} onClick={onCheck}>
        Check again
      </PillButton>
    );
  }
  if (failure.why === "missing") {
    return (
      <>
        <ReloadButton>Reload page</ReloadButton>
        <PillLink href={VARIAL_URL} target="_blank" rel="noreferrer" variant="ghost" chip={false}>
          Get Varial
        </PillLink>
      </>
    );
  }
  if (failure.why === "storage") {
    return <ReloadButton>Reload page</ReloadButton>;
  }
  if (failure.why === "refused") {
    return (
      <PillButton chip={false} onClick={onClose}>
        Close
      </PillButton>
    );
  }
  return (
    <PillButton chip={false} onClick={onRetry}>
      Try again
    </PillButton>
  );
}
