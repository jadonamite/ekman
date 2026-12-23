import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { visitorOf } from "./caller.mjs";

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const load = async () => [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }];
const good = {
  iss: "https://oidc.vercel.com/jadonamites-projects",
  aud: "https://vercel.com/jadonamites-projects",
  project_id: "prj_NHAh3Eu9IP8ZRwatAEC8vuVeBREB",
  environment: "production",
  exp: Date.now() / 1000 + 600,
};

function sign(claims, key = privateKey, alg = "RS256") {
  const text = [{ alg, kid: "k1" }, claims].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
  return `${text}.${crypto.sign("RSA-SHA256", Buffer.from(text), key).toString("base64url")}`;
}

const seen = (token) =>
  visitorOf({ headers: { authorization: `Bearer ${token}`, "x-visitor": "1.1.1.1", "cf-connecting-ip": "9.9.9.9" }, socket: {} }, load);

test("the web app may name its visitor", async () => {
  assert.equal(await seen(sign(good)), "1.1.1.1");
});

test("nobody else may", async () => {
  for (const token of [
    "junk",
    sign(good, stranger),
    sign(good, privateKey, "none"),
    sign({ ...good, project_id: "prj_other" }),
    sign({ ...good, environment: "preview" }),
    sign({ ...good, iss: "https://oidc.vercel.com/someone" }),
    sign({ ...good, exp: Date.now() / 1000 - 1 }),
  ]) {
    assert.equal(await seen(token), "9.9.9.9");
  }
});
