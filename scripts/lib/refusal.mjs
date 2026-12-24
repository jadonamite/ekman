/** A request turned down for a reason the caller can be told. */
export class Refusal extends Error {
  /** `retry` tells the caller that the same request will work shortly. */
  constructor(status, message, retry) {
    super(message);
    this.status = status;
    this.retry = retry;
  }
}
