import { Address, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { UNIT } from "./config.mjs";
import { compose, maskEmail, validEmail } from "./mail.mjs";
import { alertsMessage, checkSigned } from "./proof.mjs";
import { Limit } from "./lanes.mjs";
import { Refusal } from "./refusal.mjs";
import { read } from "./tx.mjs";

const HOUR = 3_600_000;
const CONFIRM_SECS = 86_400;
const ENTRY = 64;
/** History kinds that mean a sweep moved money, and a payout went out. */
const SWEPT = new Set([0, 1]);
const PAID = 5;

const money = (raw, code) =>
  `${(Number(BigInt(raw)) / Number(UNIT)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
const short = (address) => `${address.slice(0, 4)}...${address.slice(-4)}`;
const entryNames = (id) => [`m0:${id}`, `m1:${id}`];
const stopName = (id) => `s:${id}`;
const entryKey = (e) => `${e.at}:${e.kind}:${e.id}:${e.amount}`;

/** The newest entry of a history, to compare the next reading against. */
export const markOf = (history) => {
  const last = history.at(-1);
  return last ? { key: entryKey(last), at: last.at } : { key: null, at: 0 };
};

/** Entries added since `mark`. The history is capped, so its length says nothing. */
export function entriesSince(history, mark) {
  if (!mark) return [];
  const at = history.findLastIndex((e) => entryKey(e) === mark.key);
  return at >= 0 ? history.slice(at + 1) : history.filter((e) => e.at > mark.at);
}

/**
 * Email alerts for treasury owners. Addresses are kept encrypted in the registry's data entries,
 * and only start after the owner confirms them from the email.
 */
export class Alerts {
  constructor({ fund, mailer, tokens, sealer, site, log = console.log }) {
    Object.assign(this, { fund, mailer, tokens, sealer, site, log });
    /** Email by treasury id. */
    this.to = new Map();
    this.seen = new Map();
    this.ledger = null;
    this.asks = new Limit(5, HOUR);
    // Opening a treasury is free, so mail is also capped per address and overall.
    this.perAddress = new Limit(3, HOUR);
    this.allAsks = new Limit(60, HOUR);
    /** When each treasury's owner last stopped alerts, so older links stay dead. */
    this.stopped = new Map();
  }

  /** Reads stored addresses from the registry entries loaded at start. */
  load(entries) {
    for (const id of this.fund.treasuries.keys()) {
      const stopped = Number(entries.get(stopName(id)) ?? 0);
      if (stopped) this.stopped.set(id, stopped);
      const [a, b] = entryNames(id).map((name) => entries.get(name) ?? "");
      if (!a) continue;
      const email = this.sealer.open(Buffer.from(a + (b === "-" ? "" : b), "base64"));
      if (email) this.to.set(id, email);
    }
  }

  async #store(id, email) {
    const [a, b] = entryNames(id);
    if (!email) {
      await this.fund.record(a, null);
      await this.fund.record(b, null);
      return;
    }
    // Both entries always exist, so removing them never fails. "-" marks an empty second half.
    const sealed = this.sealer.seal(email).toString("base64");
    await this.fund.record(a, sealed.slice(0, ENTRY));
    await this.fund.record(b, sealed.slice(ENTRY) || "-");
  }

  #stopUrl(id, email) {
    const token = this.tokens.make({ t: id, e: email, k: "stop" });
    return { page: `${this.site}/alerts/stop?t=${token}`, post: `${this.site}/api/alerts/stop?t=${token}` };
  }

  status(id) {
    const email = this.to.get(id);
    return { ready: this.mailer.ready, to: email ? maskEmail(email) : null };
  }

  /** An owner asks for alerts at `email`, or to stop them with an empty one. */
  async ask({ treasury, email, at, signature }) {
    if (!this.mailer.ready) throw new Refusal(503, "Email alerts are not set up on this service.");
    const found = this.fund.treasuries.get(treasury);
    if (!found) throw new Refusal(404, "This treasury was not opened here.");
    email = typeof email === "string" ? email.trim() : "";
    if (email && !validEmail(email)) throw new Refusal(400, "Enter a valid email address of up to 68 characters.");
    checkSigned(found.owner, alertsMessage(treasury, email, at), at, signature);
    if (!email) {
      await this.#remove(treasury);
      return { to: null };
    }
    if (!this.asks.take(treasury)) throw new Refusal(429, "Too many confirmation emails for this treasury. Try again in an hour.");
    if (!this.perAddress.take(email.toLowerCase()) || !this.allAsks.take("all")) {
      throw new Refusal(429, "Too many confirmation emails just now. Try again in an hour.");
    }
    const now = Math.floor(Date.now() / 1000);
    const token = this.tokens.make({ t: treasury, e: email, k: "on", i: now, x: now + CONFIRM_SECS });
    await this.mailer.send(
      email,
      compose({
        subject: "Confirm Ekman alerts",
        lines: [
          `Someone asked for alerts about treasury ${short(treasury)} to be sent here.`,
          "Confirm to get a short note when money is added, a sweep runs or a payout goes out. If this was not you, ignore this email.",
        ],
        link: { label: "Confirm alerts", url: `${this.site}/alerts/confirm?t=${token}` },
        stop: this.#stopUrl(treasury, email),
      }),
    );
    return { sent: maskEmail(email) };
  }

  /** Turns alerts on from a confirmation link. */
  async confirm(token) {
    const data = this.tokens.read(token);
    if (data?.k !== "on" || !this.fund.treasuries.has(data.t)) throw new Refusal(400, "This link has expired or is not valid.");
    if ((this.stopped.get(data.t) ?? 0) >= (data.i ?? 0)) {
      throw new Refusal(400, "Alerts were stopped after this link was sent. Ask for a new one.");
    }
    const before = this.to.get(data.t);
    if (before !== data.e) {
      await this.#store(data.t, data.e);
      this.to.set(data.t, data.e);
      if (before) {
        await this.mailer
          .send(before, compose({ subject: "Ekman alerts moved", lines: [`Alerts for treasury ${short(data.t)} now go to ${maskEmail(data.e)}.`], stop: this.#stopUrl(data.t, before) }))
          .catch((err) => this.log(`mail: ${err.message}`));
      }
    }
    return { to: maskEmail(data.e) };
  }

  /** Stops alerts from the link in any alert. */
  async stop(token) {
    const data = this.tokens.read(token);
    if (data?.k !== "stop") throw new Refusal(400, "This link is not valid.");
    if (this.to.get(data.t) === data.e) await this.#remove(data.t);
    return { stopped: true };
  }

  async #remove(id) {
    const now = Math.floor(Date.now() / 1000);
    await this.fund.record(stopName(id), String(now));
    this.stopped.set(id, now);
    if (!this.to.has(id)) return;
    await this.#store(id, null);
    this.to.delete(id);
  }

  /** Looks for new money, sweeps and payouts at every treasury with alerts, and emails a note. */
  async watch() {
    if (!this.mailer.ready || this.to.size === 0) return;
    const { server, cash, desk } = this.fund;
    const code = this.fund.describe().cashCode;
    const latest = (await server.getLatestLedger()).sequence;
    const from = this.ledger ?? latest;
    let added = new Map();
    if (from <= latest) {
      try {
        added = await this.#deposits([...this.to.keys()], from, cash, desk);
        this.ledger = latest + 1;
      } catch (err) {
        // Read again next time, without going back further than the network keeps events.
        this.ledger = Math.max(from, latest - 1_000);
        this.log(`alerts: deposits not read: ${err.message.slice(0, 200)}`);
      }
    } else this.ledger = latest + 1;

    for (const [id, email] of this.to) {
      const lines = (added.get(id) ?? []).map((amount) => `Money added: ${money(amount, code)}.`);
      const history = await read(server, id, "history").catch((err) => {
        this.log(`alerts: history of ${id.slice(0, 6)} not read: ${err.message.slice(0, 200)}`);
        return null;
      });
      if (history) {
        const fresh = entriesSince(history, this.seen.get(id));
        this.seen.set(id, markOf(history));
        for (const entry of fresh) {
          if (SWEPT.has(entry.kind)) lines.push(entry.kind === 0 ? `Sweep: ${money(entry.amount, code)} moved into the fund.` : "Sweep: shares sent to the fund to bring cash back.");
          if (entry.kind === PAID) lines.push(`Payout #${entry.id} sent: ${money(entry.amount, code)}.`);
        }
      }
      if (lines.length === 0) continue;
      await this.mailer
        .send(
          email,
          compose({
            subject: lines.length === 1 ? lines[0].replace(/\.$/, "") : `${lines.length} updates on your treasury`,
            lines,
            link: { label: "Open your treasury", url: `${this.site}/treasury/${id}` },
            stop: this.#stopUrl(id, email),
          }),
        )
        .catch((err) => this.log(`mail ${id.slice(0, 6)}: ${err.message}`));
    }
  }

  /** Cash transfers into each treasury since `from`, leaving out cash coming back from the fund. */
  async #deposits(ids, from, cash, desk) {
    const found = new Map();
    const transfer = nativeToScVal("transfer", { type: "symbol" }).toXDR("base64");
    for (let i = 0; i < ids.length; i += 5) {
      const filters = ids.slice(i, i + 5).map((id) => ({
        type: "contract",
        contractIds: [cash],
        topics: [[transfer, "*", Address.fromString(id).toScVal().toXDR("base64"), "*"]],
      }));
      const res = await this.fund.server.getEvents({ startLedger: from, filters, limit: 200 });
      for (const event of res.events) {
        const [, fromAddr, toAddr] = event.topic.map((t) => scValToNative(typeof t === "string" ? xdr.ScVal.fromXDR(t, "base64") : t));
        if (fromAddr === desk) continue;
        const value = scValToNative(typeof event.value === "string" ? xdr.ScVal.fromXDR(event.value, "base64") : event.value);
        const amount = typeof value === "object" && value !== null ? value.amount : value;
        found.set(toAddr, [...(found.get(toAddr) ?? []), amount]);
      }
    }
    return found;
  }
}
