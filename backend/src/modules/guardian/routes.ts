import {
  getAge,
  guardianConfirmRequestSchema,
  guardianRevokeOpen,
  maskEmail,
  tokenRequestSchema,
  type GuardianRevokeResponse
} from "@sffl/shared";
import type { FastifyInstance } from "fastify";

import { getEnv } from "../../config/env.js";
import { hashToken } from "../../lib/crypto.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { deleteAccount } from "../auth/accounts.js";
import { accountClosedMessage } from "../auth/emails.js";
import { getRequestMeta } from "../auth/session.js";
import { leaveAllSharedMoments, separateFromParent } from "../shared/data.js";
import { leaveAllGroupStories } from "../story/participants.js";
import { checkGuardianConfirmation, guardianPurpose } from "./service.js";

const strictRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

/** Public endpoints opened from the link in the guardian's email (token in body, never in the URL log). */
export async function guardianRoutes(app: FastifyInstance) {
  app.post("/guardian-consent/lookup", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const consent = await prisma.guardianConsent.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
      select: {
        confirmedAt: true,
        expiresAt: true,
        sentAt: true,
        controlSentAt: true,
        user: { select: { email: true, deletedAt: true, birthMonth: true, birthYear: true, market: true } }
      }
    });
    if (!consent || consent.user.deletedAt) return reply.code(404).send({ error: "INVALID_TOKEN" });

    return reply.send({
      childEmail: maskEmail(consent.user.email),
      purpose: guardianPurpose(consent.user),
      status: consent.confirmedAt ? "CONFIRMED" : "PENDING",
      expired: !consent.confirmedAt && consent.expiresAt.getTime() <= Date.now(),
      canRevoke: guardianRevokeOpen(consent)
    });
  });

  app.post("/guardian-consent/confirm", { config: strictRateLimit }, async (request, reply) => {
    const parsed = guardianConfirmRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const consent = await prisma.guardianConsent.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
      select: { id: true, guardianEmail: true, confirmedAt: true, expiresAt: true, user: { select: { deletedAt: true } } }
    });
    if (!consent || consent.user.deletedAt) return reply.code(404).send({ error: "INVALID_TOKEN" });
    if (consent.confirmedAt) return reply.send({ status: "CONFIRMED" });
    if (consent.expiresAt.getTime() <= Date.now()) return reply.code(410).send({ error: "TOKEN_EXPIRED" });

    const guardianAccount = await prisma.user.findFirst({
      where: { email: consent.guardianEmail, deletedAt: null },
      select: { birthMonth: true, birthYear: true }
    });
    const confirmedChildren = await prisma.guardianConsent.count({
      where: { guardianEmail: consent.guardianEmail, confirmedAt: { not: null }, id: { not: consent.id }, user: { deletedAt: null } }
    });
    const check = checkGuardianConfirmation({
      declaredBirthYear: parsed.data.guardianBirthYear,
      guardianAccountAge: guardianAccount ? getAge({ month: guardianAccount.birthMonth, year: guardianAccount.birthYear }) : null,
      confirmedChildren
    });
    if (check !== "OK") {
      request.log.info({ code: check }, "Guardian confirmation refused");
      return reply.code(422).send({ error: check });
    }

    const meta = getRequestMeta(request);
    await prisma.guardianConsent.update({
      where: { id: consent.id },
      data: {
        confirmedAt: new Date(),
        confirmedIp: meta.ipAddress,
        confirmedUserAgent: meta.userAgent,
        guardianBirthYear: parsed.data.guardianBirthYear,
        controlSentAt: null
      }
    });
    return reply.send({ status: "CONFIRMED" });
  });

  /**
   * "Nisam ja" from the confirmation page or the control email: the person with the guardian's mailbox did not give
   * the consent (or takes it back). A young child's account is closed and its photos are purged; a teenager's parent
   * link is removed and the two are separated on shared photos.
   */
  app.post("/guardian-consent/revoke", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const consent = await prisma.guardianConsent.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
      select: {
        id: true,
        userId: true,
        guardianEmail: true,
        sentAt: true,
        controlSentAt: true,
        user: { select: { email: true, locale: true, deletedAt: true, birthMonth: true, birthYear: true, market: true } }
      }
    });
    if (!consent || consent.user.deletedAt) return reply.code(404).send({ error: "INVALID_TOKEN" });
    if (!guardianRevokeOpen(consent)) return reply.code(410).send({ error: "REVOKE_EXPIRED" });

    const purpose = guardianPurpose(consent.user);
    if (purpose === "CONSENT") {
      // Told before the account (and its address) is gone.
      await sendMail(accountClosedMessage(consent.user.locale, consent.user.email, `${getEnv().APP_URL}/register`), request.log);
      await deleteAccount(consent.userId);
      await leaveAllSharedMoments(consent.userId, request.log);
      await leaveAllGroupStories(consent.userId, request.log);
      void recordStat("user.deleted");
      request.log.info("Child account closed by the guardian");
    } else {
      await prisma.guardianConsent.delete({ where: { id: consent.id } });
      await separateFromParent(consent.userId, consent.guardianEmail, request.log);
      request.log.info("Parent link removed by the parent");
    }
    const answer: GuardianRevokeResponse = { status: "REVOKED", purpose };
    return reply.send(answer);
  });
}
