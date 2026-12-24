"use client";

import { useEffect, useRef, type ReactNode } from "react";
import "./modal.css";

/** The site's pop-up. Closes with the button, Escape or `shown`. */
export function Modal({
  shown,
  onClose,
  labelledBy,
  foot,
  focusFoot = true,
  children,
}: {
  shown: boolean;
  onClose: () => void;
  labelledBy: string;
  foot: ReactNode;
  /** Gives the first button in the foot the focus, so Enter carries on. */
  focusFoot?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const footer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (shown && !dialog.current?.open) dialog.current?.showModal();
    if (!shown) dialog.current?.close();
  }, [shown]);

  useEffect(() => {
    if (shown && focusFoot) footer.current?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
  }, [shown, focusFoot]);

  return (
    <dialog ref={dialog} className="modal" aria-labelledby={labelledBy} onClose={onClose}>
      <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
        <svg viewBox="0 0 256 256" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d="M208.49,191.51a12,12,0,0,1-17,17L128,145,64.49,208.49a12,12,0,0,1-17-17L111,128,47.51,64.49a12,12,0,0,1,17-17L128,111l63.51-63.52a12,12,0,0,1,17,17L145,128Z" />
        </svg>
      </button>
      {children}
      <div className="modal-foot" ref={footer}>
        {foot}
      </div>
    </dialog>
  );
}
