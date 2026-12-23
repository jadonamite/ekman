import crypto from "node:crypto";

/** The web app's project on Vercel, which signs a token for each of its server requests. */
const ISSUER = "https://oidc.vercel.com/jadonamites-projects";
const AUDIENCE = "https://vercel.com/jadonamites-projects";
const PROJECT = "prj_NHAh3Eu9IP8ZRwatAEC8vuVeBREB";
const KEYS_FOR_MS = 3_600_000;
const REFETCH_AFTER_MS = 60_000;

let known = { at: 0, keys: [] };

async function fetchKeys() {
  const res = await fetch(`${ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`Signing keys: ${res.status}`);
  return (await res.json()).keys;
}

async function keyFor(kid, load) {
  const age = Date.now() - known.at;
  const found = known.keys.find((key) => key.kid === kid);
  if ((found && age < KEYS_FOR_MS) || age < REFETCH_AFTER_MS) return found;
  known = { at: Date.now(), keys: await load() };
  return known.keys.find((key) => key.kid === kid);
}

const decode = (part) => JSON.parse(Buffer.from(part, "base64url"));

/** Whether a token was signed by Vercel for the live web app. */
export async function isWebApp(token, load = fetchKeys, now = Date.now() / 1000) {
  try {
    const [head, body, signature] = token.split(".");
    const { alg, kid } = decode(head);
    if (alg !== "RS256") return false;
    const jwk = await keyFor(kid, load);
    if (!jwk) return false;
    const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
    if (!crypto.verify("RSA-SHA256", Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))) return false;
    const claims = decode(body);
    return (
      claims.iss === ISSUER &&
      claims.aud === AUDIENCE &&
      claims.project_id === PROJECT &&
      claims.environment === "production" &&
      claims.exp > now
    );
  } catch {
    return false;
  }
}

/** The visitor's address. The web app's word is taken only when its token checks out. */
export async function visitorOf(req, load) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
  const named = req.headers["x-visitor"];
  if (token && named && (await isWebApp(token, load))) return String(named).slice(0, 64);
  return (
    req.headers["cf-connecting-ip"] ||
    String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() ||
    req.socket.remoteAddress
  );
}
