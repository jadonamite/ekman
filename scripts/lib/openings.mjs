import { Limit } from "./lanes.mjs";
import { Refusal } from "./refusal.mjs";

const HOUR = 3_600_000;

/** How many treasuries may be opened in an hour, by one visitor and by everyone. */
export class Openings {
  constructor(perVisitor = 3, overall = 40) {
    this.perVisitor = new Limit(perVisitor, HOUR);
    this.overall = new Limit(overall, HOUR);
  }

  /** Runs one opening. A refusal uses up nothing, and a failed opening gives its place back. */
  async run(visitor, job) {
    if (!this.perVisitor.take(visitor)) {
      throw new Refusal(429, `This network has opened ${this.perVisitor.max} treasuries in the last hour, which is the limit.`);
    }
    if (!this.overall.take("all")) {
      this.perVisitor.undo(visitor);
      throw new Refusal(429, `Ekman has opened ${this.overall.max} treasuries in the last hour, which is its limit.`);
    }
    try {
      return await job();
    } catch (err) {
      this.perVisitor.undo(visitor);
      this.overall.undo("all");
      throw err;
    }
  }
}
