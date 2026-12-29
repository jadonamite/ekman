const PAUSED = "The treasury is paused. The owner must resume it before this action can continue.";

/** The treasury's own error codes, by the method that raises them. */
const ERRORS: Record<string, Record<number, string>> = {
  sweep: { 1: PAUSED },
  set_policy: { 3: "The safety margin cannot be negative and the minimum move must be above zero." },
  pay: {
    1: PAUSED,
    8: "That payout is no longer scheduled. Reload the page to see the current list.",
    9: "That payout is not due yet.",
    10: "There is not enough cash available for this payout.",
  },
  add_payout: {
    2: "Enter an amount greater than zero.",
    4: "The due time has already passed. Choose a later time.",
    5: "The treasury cannot pay itself. Enter another address.",
    6: "The treasury already has 50 scheduled payouts. Pay or cancel one before adding another.",
  },
  cancel_payout: { 8: "That payout is no longer scheduled. Reload the page to see the current list." },
  transfer: {
    10: "There is not enough USDC in your wallet for this amount.",
    13: "Your wallet does not hold USDC yet.",
  },
  withdraw: {
    2: "Enter an amount greater than zero.",
    10: "There is not enough cash in the treasury. Take everything out of the fund first.",
  },
};

/** An error whose message is written for the person who clicked. */
export class ActionError extends Error {}

export function fail(message: string): never {
  throw new ActionError(message);
}

/** Turns a refused simulation into a message for the person who clicked. */
export function refusal(method: string, error: string): Error {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1]);
  const known = ERRORS[method]?.[code];
  return known ? new ActionError(known) : new Error(`${method}: ${error}`);
}

export function explain(err: unknown): string {
  if (err instanceof ActionError) return err.message;
  console.error("[action]", err);
  return "The testnet did not accept the transaction. Wait a few seconds, then try again.";
}
