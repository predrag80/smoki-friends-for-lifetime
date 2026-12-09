import { GUARDIAN_CONTROL_EMAIL_HOURS, maskEmail } from "@sffl/shared";

import { getEnv } from "../../config/env.js";
import { generateToken, hashToken } from "../../lib/crypto.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { guardianControlMessage } from "../auth/emails.js";
import { guardianPurpose } from "./service.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

const HOUR_MS = 60 * 60 * 1000;

/**
 * Worker: GUARDIAN_CONTROL_EMAIL_HOURS after a guardian confirmed, the guardian gets a summary with "Nisam ja"
 * (decided 2026-12-07). A new link replaces the confirmation link; it opens the same page, which offers the revoke.
 */
export async function sendGuardianControlEmails(logger: Logger, now = new Date(), batchSize = 50): Promise<number> {
  const due = await prisma.guardianConsent.findMany({
    where: {
      controlSentAt: null,
      confirmedAt: { lte: new Date(now.getTime() - GUARDIAN_CONTROL_EMAIL_HOURS * HOUR_MS) },
      user: { deletedAt: null }
    },
    select: {
      id: true,
      guardianEmail: true,
      user: { select: { email: true, username: true, locale: true, birthMonth: true, birthYear: true, market: true } }
    },
    take: batchSize
  });

  for (const consent of due) {
    const token = generateToken();
    // Marked before sending, so a failing mailbox is not emailed on every run; the page still works with this link.
    // Only if no other run marked it meanwhile: a second email would replace the link of the first.
    const marked = await prisma.guardianConsent.updateMany({
      where: { id: consent.id, controlSentAt: null },
      data: { tokenHash: hashToken(token), controlSentAt: now }
    });
    if (marked.count === 0) continue;
    const child = consent.user.username ? `@${consent.user.username}` : maskEmail(consent.user.email);
    const link = `${getEnv().APP_URL}/guardian-consent?token=${encodeURIComponent(token)}`;
    await sendMail(
      guardianControlMessage(consent.user.locale, consent.guardianEmail, link, child, guardianPurpose(consent.user, now)),
      logger
    );
  }
  if (due.length > 0) logger.info({ count: due.length }, "Guardian control emails sent");
  return due.length;
}
