import type { AppLocale } from "@sffl/shared";

import type { MailMessage } from "../../lib/mailer.js";
import { pickCopy, renderEmail, type LocalizedCopy } from "../auth/emails.js";

/** Serbian copy; other locales fall back to it until client translations arrive. */
const inviteCopy: LocalizedCopy = {
  sr: {
    subject: "{from} te poziva u svoj Smoki krug prijatelja",
    heading: "Poziv za prijateljstvo",
    body:
      "{from} želi da se poveže sa tobom u aplikaciji Smoki Friend for a Lifetime. Kad prihvatiš poziv, postajete " +
      "prijatelji i svako od vas može da napravi zajednički Smoki film sa drugim. Link važi {hours} sati.",
    cta: "Pogledaj poziv",
    footer: "Ako ne poznaješ pošiljaoca, slobodno ignoriši ovu poruku. Bez tvog prihvatanja niste povezani."
  }
};

const acceptedCopy: LocalizedCopy = {
  sr: {
    subject: "{friend} je prihvatio/la tvoj poziv",
    heading: "Novi prijatelj u tvom krugu",
    body: "{friend} je prihvatio/la tvoj poziv i sada ste prijatelji. Možete da pravite zajedničke Smoki filmove.",
    cta: "Otvori Moje ljude",
    footer: "Film pokreće onaj ko ga napravi; poziv ne pravi film sam od sebe."
  }
};

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

export function friendInviteMessage(
  locale: AppLocale,
  to: string,
  link: string,
  values: { from: string; hours: number }
): MailMessage {
  const copy = pickCopy(inviteCopy, locale);
  const strings = { from: values.from, hours: String(values.hours) };
  const subject = fill(copy.subject, strings);
  return { to, subject, ...renderEmail({ ...copy, subject }, link, fill(copy.body, strings)) };
}

export function friendAcceptedMessage(locale: AppLocale, to: string, link: string, friend: string): MailMessage {
  const copy = pickCopy(acceptedCopy, locale);
  const subject = fill(copy.subject, { friend });
  return { to, subject, ...renderEmail({ ...copy, subject }, link, fill(copy.body, { friend })) };
}
