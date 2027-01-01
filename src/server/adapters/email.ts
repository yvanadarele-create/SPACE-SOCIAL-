import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import { log } from "../log";

export type Email = { to: string; subject: string; text: string };
type EmailProvider = { send(mail: Email): Promise<void> };

/** Development only: nothing leaves the machine. The last messages are kept so that tests can follow links. */
export const outbox: Email[] = [];
const logProvider: EmailProvider = {
  async send(mail) {
    outbox.push(mail);
    if (outbox.length > 200) outbox.shift();
    if (env().APP_ENV === "development") console.log(`\n--- email (not sent) to ${mail.to}\n${mail.subject}\n${mail.text}\n---\n`);
  },
};

function fromParts() {
  const m = /^(.*)<(.+)>$/.exec(env().EMAIL_FROM);
  return m ? { name: m[1].trim(), email: m[2].trim() } : { name: "Space Social", email: env().EMAIL_FROM };
}
const brevo: EmailProvider = {
  async send(mail) {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env().BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: fromParts(), to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Brevo answered ${res.status}`);
  },
};
const smtp: EmailProvider = {
  async send(mail) {
    await nodemailer.createTransport(env().SMTP_URL!).sendMail({ from: env().EMAIL_FROM, ...mail });
  },
};

/** Email is never allowed to break the action that triggered it. */
export async function sendEmail(mail: Email): Promise<boolean> {
  try {
    await { log: logProvider, brevo, smtp }[env().EMAIL_PROVIDER].send(mail);
    return true;
  } catch (e) {
    log.error("email.failed", e);
    return false;
  }
}
