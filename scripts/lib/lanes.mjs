/** Runs jobs that share a name one after another, and jobs with different names side by side. */
export class Lanes {
  #tails = new Map();

  run(name, job) {
    const result = (this.#tails.get(name) ?? Promise.resolve()).then(job);
    const tail = result.catch(() => {});
    this.#tails.set(name, tail);
    tail.then(() => {
      if (this.#tails.get(name) === tail) this.#tails.delete(name);
    });
    return result;
  }
}

/** Allows `max` uses per key within `windowMs`. */
export class Limit {
  #uses = new Map();

  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
  }

  take(key, now = Date.now()) {
    for (const [k, times] of this.#uses) {
      if (times.at(-1) <= now - this.windowMs) this.#uses.delete(k);
    }
    const recent = (this.#uses.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (recent.length >= this.max) return false;
    this.#uses.set(key, [...recent, now]);
    return true;
  }

  /** Gives back the latest use, for something that did not work out. */
  undo(key) {
    const times = this.#uses.get(key)?.slice(0, -1);
    if (times?.length) this.#uses.set(key, times);
    else this.#uses.delete(key);
  }
}
