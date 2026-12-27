/** Email through Resend's HTTP API. Every message carries a one-click way to stop alerts. */
const RESEND_URL = "https://api.resend.com/emails";
const MAX_EMAIL = 68;

export function validEmail(email) {
  return typeof email === "string" && email.length <= MAX_EMAIL && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i.test(email);
}

/** `jadon@example.com` becomes `ja***@example.com`. */
export function maskEmail(email) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}***@${domain}`;
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * Builds the message. `lines` are short plain sentences. `stop` is required, so no alert can go
 * out without a way to stop it: `stop.page` for the link, `stop.post` for one-click unsubscribe.
 */
export function compose({ subject, lines, link, stop }) {
  if (!stop?.page || !stop?.post) throw new Error("An alert needs a way to stop alerts");
  const stopUrl = stop.page;
  const text = [...lines, "", link ? `${link.label}: ${link.url}` : null, "", `Stop these emails: ${stopUrl}`]
    .filter((line) => line !== null)
    .join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#141414">
${lines.map((line) => `<p style="margin:0 0 12px">${escape(line)}</p>`).join("\n")}
${link ? `<p style="margin:16px 0"><a href="${escape(link.url)}">${escape(link.label)}</a></p>` : ""}
<p style="margin:24px 0 0;font-size:12px;color:#666">Ekman treasury alerts. <a href="${escape(stopUrl)}" style="color:#666">Stop these emails</a></p>
</div>`;
  return {
    subject,
    text,
    html,
    headers: { "List-Unsubscribe": `<${stop.post}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

export class Mailer {
  constructor({ apiKey = process.env.RESEND_API_KEY, from = process.env.EKMAN_MAIL_FROM || "Ekman <alerts@send.namite.xyz>", log = console.log } = {}) {
    this.apiKey = apiKey || null;
    this.from = from;
    this.log = log;
  }

  get ready() {
    return this.apiKey !== null;
  }

  async send(to, message) {
    if (!this.ready) throw new Error("RESEND_API_KEY is not set");
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [to], ...message }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}
