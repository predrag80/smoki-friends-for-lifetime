import nodemailer, { type Transporter } from "nodemailer";

import { getEnv, type Env } from "../config/env.js";
import { mailRouteFor, parseRecipientList } from "./mail-routing.js";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe for reminder emails. */
  headers?: Record<string, string>;
};
type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

let transporter: Transporter | null = null;
let catchTransporter: Transporter | null = null;

function smtpTransport(env: Env): Transporter {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
  });
  return transporter;
}

/** The test inbox (Mailpit) for recipients off SMTP_ALLOWED_RECIPIENTS. */
function catchTransport(env: Env): Transporter {
  catchTransporter ??= nodemailer.createTransport({ host: env.SMTP_CATCH_HOST, port: env.SMTP_CATCH_PORT, secure: false });
  return catchTransporter;
}

/**
 * Sends an email. Failures are logged and never thrown, so a mail outage does not break
 * registration; users can request the email again.
 */
export async function sendMail(message: MailMessage, logger: Logger): Promise<boolean> {
  const env = getEnv();
  const route = mailRouteFor(message.to, {
    smtpHost: env.SMTP_HOST,
    catchHost: env.SMTP_CATCH_HOST,
    allowed: parseRecipientList(env.SMTP_ALLOWED_RECIPIENTS)
  });

  if (route === "NONE") {
    const reason = env.SMTP_HOST ? "recipient not on SMTP_ALLOWED_RECIPIENTS and no SMTP_CATCH_HOST" : "SMTP_HOST not set";
    logger.info({ subject: message.subject }, `Email not sent: ${reason}`);
    return false;
  }

  try {
    const transport = route === "SMTP" ? smtpTransport(env) : catchTransport(env);
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
    if (route === "CATCH") logger.info({ subject: message.subject }, "Email kept in the test inbox (recipient not on the list)");
    return true;
  } catch (error) {
    logger.error({ err: error, subject: message.subject, route }, "Email sending failed");
    return false;
  }
}
