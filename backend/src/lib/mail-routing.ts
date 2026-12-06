/**
 * Which SMTP server an email goes through. A dev server sends real email only to the recipients on
 * SMTP_ALLOWED_RECIPIENTS (addresses, or "@domain" for a whole domain); everyone else's email goes to the test inbox
 * (SMTP_CATCH_HOST, Mailpit), so a public dev server never mails strangers. An empty list sends every email through
 * SMTP_HOST (production).
 */
export type MailRoute = "SMTP" | "CATCH" | "NONE";

export function parseRecipientList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/** "Ana+qa1@Gmail.com" → "ana@gmail.com": a plus tag reaches the same mailbox. */
function mailbox(email: string): string {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0) return address;
  return `${address.slice(0, at).split("+")[0]}${address.slice(at)}`;
}

export function isAllowedRecipient(email: string, allowed: readonly string[]): boolean {
  const address = mailbox(email);
  const domain = address.slice(address.lastIndexOf("@"));
  return allowed.some((entry) => (entry.startsWith("@") ? entry === domain : mailbox(entry) === address));
}

export function mailRouteFor(
  to: string,
  config: { smtpHost?: string; catchHost?: string; allowed: readonly string[] }
): MailRoute {
  if (!config.smtpHost) return "NONE";
  if (config.allowed.length === 0 || isAllowedRecipient(to, config.allowed)) return "SMTP";
  return config.catchHost ? "CATCH" : "NONE";
}
