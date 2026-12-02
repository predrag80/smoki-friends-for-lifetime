import type { AppLocale } from "@sffl/shared";

import type { MailMessage } from "../../lib/mailer.js";
import { pickCopy, renderEmail, type LocalizedCopy } from "../auth/emails.js";
import type { ReminderKind } from "./service.js";

/** Serbian copy; other locales fall back to it until client translations arrive. */
const filmReadyCopy: LocalizedCopy = {
  sr: {
    subject: "Tvoj Smoki film je spreman",
    heading: "Tvoj film je spreman.",
    body: "Tvoji kadrovi su spojeni u film „{moment}”. Pogledaj ga, preuzmi ili podeli sa svojima.",
    cta: "Pogledaj film",
    footer: "Ovu poruku dobijaš jer si napravio/la priču u aplikaciji Smoki Friend for a Lifetime."
  }
};

/** Names of the Smoki moments in the emails (Serbian until translations arrive). */
export const MOMENT_NAMES: Record<string, string> = {
  MOVIE: "Filmsko veče",
  MUSIC: "Muzika",
  GAMING: "Gejming",
  CHEERING: "Navijanje",
  SURPRISE: "Iznenadi me"
};

const MARKETING_FOOTER = "Ovu poruku dobijaš jer si pristao/la da primaš novosti o kampanji. Odjava je na dnu poruke.";

const reminderCopy: Record<ReminderKind, LocalizedCopy> = {
  FIRST_STORY: {
    sr: {
      subject: "Tvoja Smoki priča još čeka",
      heading: "Jedna fotografija je dovoljna.",
      body: "Izaberi svoj Smoki momenat i pogledaj sebe juče, danas i jednog dana. Za par minuta dobijaš i film.",
      cta: "Napravi moju priču",
      footer: MARKETING_FOOTER
    }
  },
  NEW_MOMENT: {
    sr: {
      subject: "Novi Smoki momenat te čeka",
      heading: "Probaj još jedan momenat.",
      body: "Filmsko veče, muzika, gejming ili navijanje: svaki momenat ima svoje scene. Napravi novu priču i spoji omiljene kadrove u master film.",
      cta: "Izaberi momenat",
      footer: MARKETING_FOOTER
    }
  },
  INVITE_FRIEND: {
    sr: {
      subject: "Neko ti nedostaje?",
      heading: "Neko ti nedostaje?",
      body: "Tvoja priča je tu. Pozovi do četiri prijatelja na zajednički trenutak: jedna fotografija, svi zajedno, i film za vas.",
      cta: "Pozovi prijatelja",
      footer: MARKETING_FOOTER
    }
  }
};

const UNSUBSCRIBE_LABEL: Record<AppLocale, string> = {
  sr: "Odjavi se od ovih poruka",
  bs: "Odjavi se od ovih poruka",
  hr: "Odjavi se od ovih poruka",
  mk: "Odjavi se od ovih poruka",
  de: "Odjavi se od ovih poruka"
};

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/** "Tvoj film je spreman": a service message, sent once per story film. */
export function filmReadyMessage(locale: AppLocale, to: string, link: string, moment: string): MailMessage {
  const copy = pickCopy(filmReadyCopy, locale);
  return { to, subject: copy.subject, ...renderEmail(copy, link, fill(copy.body, { moment })) };
}

/**
 * A reminder with a one-click unsubscribe: a link in the footer (page in the app) and List-Unsubscribe headers that
 * mail clients use directly (POST to the API).
 */
export function reminderMessage(
  kind: ReminderKind,
  locale: AppLocale,
  to: string,
  link: string,
  unsubscribe: { pageUrl: string; oneClickUrl: string }
): MailMessage {
  const copy = pickCopy(reminderCopy[kind], locale);
  return {
    to,
    subject: copy.subject,
    ...renderEmail(copy, link, copy.body, undefined, { label: UNSUBSCRIBE_LABEL[locale], url: unsubscribe.pageUrl }),
    headers: {
      "List-Unsubscribe": `<${unsubscribe.oneClickUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
    }
  };
}
