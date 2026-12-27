import crypto from "node:crypto";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { Refusal } from "./refusal.mjs";

/** A signed request is accepted for this long after it was made. */
const FRESH_SECS = 600;

/** The text an owner signs to set or stop email alerts. An empty email stops them. */
export const alertsMessage = (treasury, email, at) => `Ekman: send alerts for ${treasury} to ${email} at ${at}`;

/** The text an owner signs to give a treasury its payment name. */
export const nameMessage = (treasury, name, at) => `Ekman: name ${treasury} ${name} at ${at}`;

/** Checks that `owner` signed `message` (SEP-53) recently. */
export function checkSigned(owner, message, at, signature, now = Date.now() / 1000) {
  if (!StrKey.isValidEd25519PublicKey(owner)) throw new Refusal(403, "Only the owner of this treasury can do that.");
  if (!Number.isInteger(at) || Math.abs(now - at) > FRESH_SECS) {
    throw new Refusal(400, "This request has expired. Try again.");
  }
  let ok = false;
  try {
    const bytes = Buffer.from(String(signature), "base64");
    ok = bytes.length === 64 && Keypair.fromPublicKey(owner).verifyMessage(message, bytes);
  } catch {
    ok = false;
  }
  if (!ok) throw new Refusal(403, "The signature does not match the owner of this treasury.");
}

/** Short tokens for links in emails: the data and an HMAC of it, both base64url. */
export class Tokens {
  #key;

  constructor(seed) {
    this.#key = crypto.createHmac("sha256", seed).update("ekman:links").digest();
  }

  #mac(text) {
    return crypto.createHmac("sha256", this.#key).update(text).digest("base64url").slice(0, 32);
  }

  make(data) {
    const body = Buffer.from(JSON.stringify(data)).toString("base64url");
    return `${body}.${this.#mac(body)}`;
  }

  /** The data in a token, or null if it was not made here or has expired. */
  read(token, now = Date.now() / 1000) {
    const [body, mac] = String(token ?? "").split(".");
    if (!body || !mac || mac.length !== 32) return null;
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(this.#mac(body)))) return null;
    try {
      const data = JSON.parse(Buffer.from(body, "base64url").toString());
      if (data.x && now > data.x) return null;
      return data;
    } catch {
      return null;
    }
  }
}

/** Encrypts short text for a public data entry. Only a holder of the seed can read it. */
export class Sealer {
  #key;

  constructor(seed) {
    this.#key = crypto.createHmac("sha256", seed).update("ekman:sealed").digest();
  }

  seal(text) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.#key, iv);
    const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }

  open(bytes) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", this.#key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
}
