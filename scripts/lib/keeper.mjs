import { arg, call, chainTime, read, submit } from "./tx.mjs";

const SUBSCRIBE_OR_REDEEM = [1, 2];
const PAUSED = 7;
const PENDING = 0;
/** The sweep before a cut-off starts this early, which leaves time for retries. */
const CUTOFF_LEAD_SECS = 75;
/** A NAV must land this long before the fund day ends. */
const STRIKE_MARGIN_SECS = 10;
const RETRY_AFTER_SECS = 60;
const SWEEP_RETRY_AFTER_SECS = 15;
/** Growth of the stand-in fund per fund day, in parts per million. */
const NAV_GROWTH_PPM = 137n;

const DESK_ERRORS = { 6: "NAV already struck", 5: "fund closed today" };
const TREASURY_ERRORS = { 1: "treasury paused", 8: "payout already handled", 9: "not due yet", 10: "not enough cash" };

const units = (amount) => (Number(amount) / 1e7).toLocaleString("en-US");

function explain(err, names) {
  return names[err.contractCode] ?? err.message.slice(0, 300);
}

/** Runs the fund's daily pricing and the treasury's sweeps and payments. */
export class Keeper {
  constructor(server, deployment, keys, log = console.log, navGrowthPpm = NAV_GROWTH_PPM) {
    this.server = server;
    this.navGrowthPpm = navGrowthPpm;
    this.deployment = deployment;
    this.keys = keys;
    this.log = log;
    this.retryAt = new Map();
    this.swept = new Set();
    this.lastPayoutId = null;
  }

  desk(method, args) {
    return read(this.server, this.deployment.desk, method, args);
  }

  treasury(method, args) {
    return read(this.server, this.deployment.treasury, method, args);
  }

  /**
   * Runs one action. After a refusal it is held back for a while; a held-back
   * action returns null, a failed one false.
   */
  async attempt(name, now, names, action, retryAfter = RETRY_AFTER_SECS) {
    if ((this.retryAt.get(name) ?? 0) > now) return null;
    try {
      const { hash } = await action();
      this.retryAt.delete(name);
      this.log(`${name}: ${hash}`);
      return true;
    } catch (err) {
      const wait = err.contractCode ? retryAfter : 0;
      this.retryAt.set(name, now + wait);
      this.log(`${name} failed: ${explain(err, names)}`);
      return false;
    }
  }

  async strikeNav(now, orders) {
    const { epoch, day_secs, cutoff_secs, closed_mask } = this.calendar;
    if (now < epoch) return true;
    const today = Math.floor((now - epoch) / day_secs);
    let ok = true;

    // Orders from a day that ended without a price cannot settle until it gets one.
    const missed = new Set(
      orders.map((o) => Number(o.dealing_day)).filter((day) => day < today),
    );
    for (const day of missed) {
      if ((await this.desk("nav_for", [arg.u64(day)])) != null) continue;
      const nav = await this.desk("nav");
      ok &= (await this.attempt(`Strike missed NAV for fund day ${day}`, now, DESK_ERRORS, () =>
        this.sendDesk("strike_missed", [arg.u64(day), arg.i128(nav)]),
      )) !== false;
    }

    const dayStart = epoch + today * day_secs;
    const open = (closed_mask & (1 << today % 7)) === 0;
    if (!open || now < dayStart + cutoff_secs) return ok;
    // A strike that lands after midnight would price the next day, so stop early.
    const deadline = dayStart + day_secs - STRIKE_MARGIN_SECS;
    if (now >= deadline - STRIKE_MARGIN_SECS) return ok;
    if ((await this.desk("nav_for", [arg.u64(today)])) != null) return ok;
    const nav = await this.desk("nav");
    const next = nav + (nav * this.navGrowthPpm) / 1_000_000n;
    ok &= (await this.attempt(
      `Strike NAV ${Number(next) / 1e7} for fund day ${today}`,
      now,
      DESK_ERRORS,
      () => this.sendDesk("strike_nav", [arg.i128(next)], { deadline }),
    )) !== false;
    return ok;
  }

  sendDesk(method, args, options) {
    return submit(
      this.server,
      this.keys.deskAdmin,
      call(this.deployment.desk, method, args),
      options,
    );
  }

  sendTreasury(method, args) {
    return submit(
      this.server,
      this.keys.keeper,
      call(this.deployment.treasury, method, args),
    );
  }

  /** Sweeps when there is something to settle or an order to place. */
  async sweep(why, now, orders, plan) {
    const ripe = orders.filter((o) => Number(o.settles_at) <= now);
    if (ripe.length === 0 && !SUBSCRIBE_OR_REDEEM.includes(plan.action)) {
      this.log(`Sweep (${why}): nothing to do`);
      return true;
    }
    return this.attempt(`Sweep (${why})`, now, TREASURY_ERRORS, async () => {
      const res = await this.sendTreasury("sweep");
      const did = { 0: "hold", 1: "subscribe", 2: "redeem" }[res.returnValue.action];
      this.log(
        `  settled ${ripe.length}, ${did} ${units(res.returnValue.amount)}; cash ${units(res.returnValue.cash)}, shares ${units(res.returnValue.shares)}`,
      );
      return res;
    }, SWEEP_RETRY_AFTER_SECS);
  }

  /** The reason a sweep is wanted now, if any. */
  sweepReason(now, orders, due, newPayout, nextCutoff) {
    const { epoch, day_secs } = this.calendar;
    const day = Math.floor((now - epoch) / day_secs);
    const beforeCutoff = nextCutoff - now <= CUTOFF_LEAD_SECS;
    const slot = beforeCutoff ? `cut-off ${nextCutoff}` : `day ${day}`;
    if (!this.swept.has(slot)) {
      return { slot, why: beforeCutoff ? "before cut-off" : "start of fund day" };
    }
    const ripe = orders.some((o) => Number(o.settles_at) <= now);
    if (ripe && (this.stuckUntil ?? 0) <= now) return { slot, why: "order due" };
    if (due.length > 0 && this.dueSwept !== due.map((p) => p.id).join()) {
      return { slot, why: "payout due" };
    }
    if (newPayout) return { slot, why: "new payout" };
    return null;
  }

  async loadCalendar() {
    if (this.calendar) return;
    const raw = await this.desk("calendar");
    this.calendar = Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [key, Number(value)]),
    );
  }

  /** The treasury's scheduled payouts and unsettled orders. */
  async load() {
    const [orders, payouts] = await Promise.all([
      this.treasury("open_orders"),
      this.treasury("payouts"),
    ]);
    return { orders: orders.filter((o) => o.status === PENDING), payouts };
  }

  /** Does everything that is due now. Returns false when something failed. */
  async tick() {
    await this.loadCalendar();
    const now = await chainTime(this.server);
    const state = await this.load();
    const priced = await this.strikeNav(now, state.orders);
    const tended = await this.tend(state);
    return Boolean(priced) && tended;
  }

  /** Sweeps and pays for the treasury. Returns false when something failed. */
  async tend({ orders, payouts }) {
    let ok = true;
    const plan = await this.treasury("plan");
    if (plan.reason === PAUSED) {
      if (!this.wasPaused) this.log("The treasury is paused; no sweeps or payments");
      this.wasPaused = true;
      // Money already on its way back from the fund is still collected.
      const at = await chainTime(this.server);
      if (!orders.some((o) => Number(o.settles_at) <= at)) return true;
      return (await this.attempt("Settle while paused", at, TREASURY_ERRORS, () => this.sendTreasury("settle"), SWEEP_RETRY_AFTER_SECS)) !== false;
    }
    this.wasPaused = false;

    const now = await chainTime(this.server);
    const due = payouts.filter((p) => Number(p.due) <= now);
    const newestId = payouts.reduce((max, p) => (p.id > max ? p.id : max), 0n);
    const newPayout = this.lastPayoutId !== null && newestId > this.lastPayoutId;
    const reason = this.sweepReason(now, orders, due, newPayout, Number(plan.next_cutoff));
    if (reason) {
      const done = await this.sweep(reason.why, now, orders, plan);
      ok &= done !== false;
      if (done) {
        this.swept.add(reason.slot);
        this.dueSwept = due.map((p) => p.id).join();
        this.lastPayoutId = newestId > (this.lastPayoutId ?? 0n) ? newestId : this.lastPayoutId;
        this.stuckUntil = now + RETRY_AFTER_SECS;
      }
    }
    if (this.lastPayoutId === null) this.lastPayoutId = newestId;

    for (const payout of due) {
      ok &= (await this.attempt(
        `Pay payout ${payout.id} (${units(payout.amount)})`,
        now,
        TREASURY_ERRORS,
        () => this.sendTreasury("pay", [arg.u64(payout.id)]),
      )) !== false;
    }
    return Boolean(ok);
  }
}
