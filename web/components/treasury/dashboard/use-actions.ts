"use client";

import { useState } from "react";
import { Failure } from "@/lib/failure";
import { act, getTestCash, type Owner, type Stage } from "@/lib/owner";
import type { TreasurySnapshot } from "@/lib/types";
import type { ActionText, Progress } from "../opening/action-dialog";
import { actionText } from "./action-text";

/** An owner's action, kept so that it can be tried or looked up again. */
export interface Job {
  name: string;
  path: string;
  body: object;
  text: ActionText;
}

export interface Notice {
  text: string;
  hash?: string;
}

/**
 * Sends treasury actions. An owner's action is signed in the browser and shown in the pop-up;
 * without an owner it goes to the local server's action routes.
 */
export function useActions({
  owner,
  snap,
  refresh,
  onDone,
}: {
  owner: Owner | null;
  snap: TreasurySnapshot;
  refresh: () => Promise<void>;
  /** Called after an owner's action goes through, with the action's name. */
  onDone: (name: string) => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [popup, setPopup] = useState(false);

  /**
   * Carries out an owner's action in the pop-up. A refusal that a form can fix is returned to the
   * form; everything else is shown on the receipt.
   */
  async function carryOut(next: Job, look?: () => Promise<unknown>): Promise<string | null> {
    if (!owner) return null;
    const tell = (state: Stage) => {
      setJob(next);
      setProgress({ state });
      setPopup(true);
    };
    const at = () => Math.floor(Date.now() / 1000);
    try {
      if (look) tell("checking");
      const hash = look ? String(await look()) : next.path === "test-usdc" ? await getTestCash(owner, tell) : await act(owner, next.path, next.body, tell);
      setJob(next);
      setProgress({ state: "done", hash, at: at() });
      setPopup(true);
      onDone(next.name);
      void refresh();
      return null;
    } catch (err) {
      if (!(err instanceof Failure)) console.error("[action]", err);
      const failure = err instanceof Failure ? err : new Failure("site");
      const inForm = next.name === "add" || next.name === "withdraw" || next.name === "deposit" || next.name === "policy";
      if (failure.why === "refused" && inForm) {
        setPopup(false);
        return failure.message;
      }
      setJob(next);
      setProgress({ state: "failed", failure, at: at() });
      setPopup(true);
      return "";
    }
  }

  async function again(look?: () => Promise<unknown>) {
    if (!job) return;
    setPending(job.name);
    const error = await carryOut(job, look);
    setPending(null);
    if (error) setNotice({ text: error });
  }

  /** Sends an action and returns its error, if any. The error is empty when a pop-up shows it. */
  async function send(name: string, path: string, body: object): Promise<string | null> {
    setPending(name);
    setNotice(null);
    if (owner) {
      const error = await carryOut({ name, path, body, text: actionText(path, body, snap) });
      setPending(null);
      return error;
    }
    try {
      const res = await fetch(`/api/actions/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { message?: string; hash?: string; error?: string };
      if (!res.ok) return json.error ?? "The action did not go through. Try again.";
      setNotice({ text: json.message ?? "Done.", hash: json.hash });
      await refresh();
      return null;
    } catch {
      return "The local server did not answer. Check that it is running and try again.";
    } finally {
      setPending(null);
    }
  }

  async function run(name: string, path: string, body: object = {}) {
    const error = await send(name, path, body);
    if (error) setNotice({ text: error });
  }

  return { pending, notice, setNotice, job, progress, popup, setPopup, send, run, again };
}
