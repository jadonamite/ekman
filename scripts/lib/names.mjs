import { StrKey } from "@stellar/stellar-sdk";
import { checkSigned, nameMessage } from "./proof.mjs";
import { Refusal } from "./refusal.mjs";

const RESERVED = new Set(["admin", "ekman", "fund", "desk", "support", "help", "treasury", "fees", "sponsor", "root", "www", "mail", "alerts"]);

/** A payment name: 3 to 32 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit. */
export function validName(name) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(name) && !RESERVED.has(name);
}

/**
 * Payment names for treasuries, as used by Stellar federation (SEP-2): `name*domain` resolves to
 * the treasury's contract address. Each name is a registry data entry `n:<name>`.
 */
export class Names {
  constructor(fund) {
    this.fund = fund;
    this.byName = new Map();
    this.byTreasury = new Map();
  }

  load(entries) {
    for (const [key, id] of entries) {
      if (!key.startsWith("n:") || !StrKey.isValidContract(id) || !this.fund.treasuries.has(id)) continue;
      this.#set(key.slice(2), id);
    }
  }

  #set(name, id) {
    this.byName.set(name, id);
    this.byTreasury.set(id, name);
  }

  lookup(name) {
    return this.byName.get(String(name).toLowerCase()) ?? null;
  }

  nameOf(id) {
    return this.byTreasury.get(id) ?? null;
  }

  /** Gives a treasury a name, freeing the one it had. Only its owner can. */
  async claim({ treasury, name, at, signature }) {
    const found = this.fund.treasuries.get(treasury);
    if (!found) throw new Refusal(404, "This treasury was not opened here.");
    name = typeof name === "string" ? name.trim().toLowerCase() : "";
    if (!validName(name)) {
      throw new Refusal(400, "Use 3 to 32 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.");
    }
    checkSigned(found.owner, nameMessage(treasury, name, at), at, signature);
    const holder = this.byName.get(name);
    if (holder === treasury) return { name };
    if (holder) throw new Refusal(409, "That name is taken. Try another.");
    const old = this.byTreasury.get(treasury);
    // Held before the write, so two owners cannot take the same name at once.
    this.byName.set(name, treasury);
    try {
      await this.fund.record(`n:${name}`, treasury);
    } catch (err) {
      this.byName.delete(name);
      throw err;
    }
    this.byTreasury.set(treasury, name);
    if (old) {
      this.byName.delete(old);
      await this.fund.record(`n:${old}`, null).catch((err) => console.error(`Old name ${old} not removed: ${err.message}`));
    }
    return { name };
  }
}
