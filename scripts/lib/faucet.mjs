import { UNIT } from "./config.mjs";
import { Limit } from "./lanes.mjs";
import { Refusal } from "./refusal.mjs";

export const TEST_CASH = 250_000n * UNIT;
const HOUR = 3_600_000;

/** Gives test dollars to the owners of treasuries, once a day each. */
export class Faucet {
  #sending = new Map();
  /** The last transaction for each owner, so an answer that got lost can be asked for again. */
  #sent = new Map();
  #perOwner = new Limit(1, 24 * HOUR);
  #perVisitor = new Limit(5, HOUR);
  #overall = new Limit(60, HOUR);

  /**
   * `balanceOf` gives an account's test dollars, or null when it does not accept them yet.
   * `send` pays them out and returns the transaction.
   */
  constructor(balanceOf, send) {
    this.balanceOf = balanceOf;
    this.send = send;
  }

  /** What became of the last request: under way, or its transaction, or nothing. */
  status(owner) {
    return { sending: this.#sending.has(owner), hash: this.#sent.get(owner) ?? null };
  }

  give(owner, visitor) {
    const running = this.#sending.get(owner);
    if (running) return running;
    const job = this.#give(owner, visitor).finally(() => this.#sending.delete(owner));
    this.#sending.set(owner, job);
    return job;
  }

  async #give(owner, visitor) {
    const before = await this.balanceOf(owner);
    if (before === null) throw new Refusal(409, "Your wallet has not accepted test USDC yet. Try again and approve it in your wallet.");
    if (before >= TEST_CASH) throw new Refusal(429, "Your wallet already has test USDC. Add it to your treasury first.");
    const undo = this.#take([
      [this.#perOwner, owner, "You can get test USDC once a day. Try again tomorrow."],
      [this.#perVisitor, visitor, "This network has asked for test USDC too often. Try again in an hour."],
      [this.#overall, "all", "A lot of people are asking for test USDC. Try again in an hour."],
    ]);
    this.#sent.delete(owner);
    let hash;
    try {
      ({ hash } = await this.send(owner, TEST_CASH));
    } catch (err) {
      // The answer can get lost after the money has arrived.
      const after = await this.balanceOf(owner).catch(() => null);
      if (!err.hash || after === null || after <= before) {
        undo();
        throw err;
      }
      hash = err.hash;
    }
    this.#sent.set(owner, hash);
    return { hash };
  }

  /** Uses up one of every limit, or none of them. */
  #take(wanted) {
    const taken = [];
    const undo = () => taken.forEach(([limit, key]) => limit.undo(key));
    for (const [limit, key, message] of wanted) {
      if (!limit.take(key)) {
        undo();
        throw new Refusal(429, message);
      }
      taken.push([limit, key]);
    }
    return undo;
  }
}
