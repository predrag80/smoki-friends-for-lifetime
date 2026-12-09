import {
  canLinkParent,
  canOfferMarketing,
  checkUsername,
  consentUpdateRequestSchema,
  getAge,
  guardianResendRequestSchema,
  maskEmail,
  parentLinkRequestSchema,
  requiresGuardianConsent,
  usernameUpdateRequestSchema
} from "@sffl/shared";
import type { FastifyInstance } from "fastify";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { limits, takeLimit } from "../../lib/throttle.js";
import {
  deleteAccount,
  isUsernameConflict,
  isUsernameUsed,
  linkParent,
  rotateGuardianToken,
  sendGuardianEmail,
  sendParentLinkEmail
} from "../auth/accounts.js";
import { loadMe } from "../auth/load-me.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { clearSessionCookie, getRequestMeta } from "../auth/session.js";
import { leaveAllSharedMoments, separateFromParent } from "../shared/data.js";
import { leaveAllGroupStories } from "../story/participants.js";

export async function meRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** Grant or revoke photo-processing and marketing consent. */
  app.post("/me/consents", async (request, reply) => {
    const parsed = consentUpdateRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const userId = getUserId(request);
    const { type, granted } = parsed.data;
    const env = getEnv();

    if (granted) {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { birthMonth: true, birthYear: true } });
      if (type === "MARKETING" && !canOfferMarketing(getAge({ month: user.birthMonth, year: user.birthYear }))) {
        return reply.code(422).send({ error: "MARKETING_NOT_ALLOWED" });
      }

      const active = await prisma.consent.findFirst({ where: { userId, type, revokedAt: null }, select: { id: true } });
      if (!active) {
        const meta = getRequestMeta(request);
        await prisma.consent.create({
          data: {
            userId,
            type,
            version: consentVersion(type, env),
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent
          }
        });
      }
    } else {
      await prisma.consent.updateMany({ where: { userId, type, revokedAt: null }, data: { revokedAt: new Date() } });
    }

    return reply.send(await loadMe(userId));
  });

  /** Choose or change the public username used for inviting friends. */
  app.put("/me/username", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const parsed = usernameUpdateRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });
    const { username } = parsed.data;
    if (checkUsername(username)) return reply.code(422).send({ error: "USERNAME_INVALID" });

    const userId = getUserId(request);
    if (await isUsernameUsed(username, userId)) return reply.code(409).send({ error: "USERNAME_TAKEN" });
    try {
      await prisma.user.update({ where: { id: userId }, data: { username } });
    } catch (error) {
      if (isUsernameConflict(error)) return reply.code(409).send({ error: "USERNAME_TAKEN" });
      throw error;
    }
    return reply.send(await loadMe(userId));
  });

  app.post(
    "/me/guardian-consent/resend",
    { config: { rateLimit: { max: 3, timeWindow: "10 minutes" } } },
    async (request, reply) => {
      const parsed = guardianResendRequestSchema.safeParse(request.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: getUserId(request) },
        select: { id: true, email: true, locale: true, birthMonth: true, birthYear: true, market: true, guardianConsent: true }
      });

      const age = getAge({ month: user.birthMonth, year: user.birthYear });
      if (!requiresGuardianConsent(age, user.market) || !user.guardianConsent) {
        return reply.code(409).send({ error: "GUARDIAN_NOT_REQUIRED" });
      }
      if (user.guardianConsent.confirmedAt) return reply.code(409).send({ error: "GUARDIAN_ALREADY_CONFIRMED" });
      if (parsed.data.guardianEmail === user.email) return reply.code(422).send({ error: "GUARDIAN_EMAIL_SAME_AS_USER" });
      // Checked before a new link replaces the one already sent.
      const recipient = parsed.data.guardianEmail ?? user.guardianConsent.guardianEmail;
      if (!(await takeLimit(limits.guardianEmails(recipient)))) return reply.code(429).send({ error: "RATE_LIMITED" });

      const { token, guardianEmail } = await rotateGuardianToken(user.id, parsed.data.guardianEmail);
      await sendGuardianEmail({ guardianEmail, childEmail: user.email, locale: user.locale, token }, request.log);
      return reply.code(202).send(await loadMe(user.id));
    }
  );

  /** A teenager above the consent age names a parent for shared photos; the parent confirms by email. */
  app.post("/me/parent-link", { config: { rateLimit: { max: 3, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const parsed = parentLinkRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: getUserId(request) },
      select: { id: true, email: true, username: true, locale: true, birthMonth: true, birthYear: true, market: true }
    });
    if (!canLinkParent(getAge({ month: user.birthMonth, year: user.birthYear }), user.market)) {
      return reply.code(409).send({ error: "PARENT_LINK_NOT_AVAILABLE" });
    }
    const { parentEmail } = parsed.data;
    if (parentEmail === user.email) return reply.code(422).send({ error: "GUARDIAN_EMAIL_SAME_AS_USER" });
    // Checked before a new link replaces the one already sent.
    if (!(await takeLimit(limits.guardianEmails(parentEmail)))) return reply.code(429).send({ error: "RATE_LIMITED" });

    const previous = await prisma.guardianConsent.findUnique({
      where: { userId: user.id },
      select: { guardianEmail: true, confirmedAt: true }
    });
    const token = await linkParent(user.id, parentEmail);
    // The new link waits for the parent again, so a confirmed parent no longer stays on photos with the teenager.
    if (previous?.confirmedAt) await separateFromParent(user.id, previous.guardianEmail, request.log);
    await sendParentLinkEmail(
      { parentEmail, child: user.username ? `@${user.username}` : maskEmail(user.email), locale: user.locale, token },
      request.log
    );
    return reply.code(202).send(await loadMe(user.id));
  });

  /** Removes the parent a teenager named (not the consent that younger children need). */
  app.delete("/me/parent-link", async (request, reply) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: getUserId(request) },
      select: { id: true, birthMonth: true, birthYear: true, market: true }
    });
    if (!canLinkParent(getAge({ month: user.birthMonth, year: user.birthYear }), user.market)) {
      return reply.code(409).send({ error: "PARENT_LINK_NOT_AVAILABLE" });
    }
    const previous = await prisma.guardianConsent.findUnique({ where: { userId: user.id }, select: { guardianEmail: true } });
    await prisma.guardianConsent.deleteMany({ where: { userId: user.id } });
    if (previous) await separateFromParent(user.id, previous.guardianEmail, request.log);
    return reply.send(await loadMe(user.id));
  });

  /**
   * Deletes the account: personal data is removed or anonymised immediately and all sessions end.
   * Stored photos and films are purged by the worker (generation phase) using deletedAt.
   */
  app.delete("/me", async (request, reply) => {
    const userId = getUserId(request);
    await deleteAccount(userId);

    void recordStat("user.deleted");
    // Shared photos of friends that show this user are removed right away (the rest is purged by the worker).
    await leaveAllSharedMoments(userId, request.log);
    await leaveAllGroupStories(userId, request.log);

    clearSessionCookie(reply);
    return reply.code(204).send();
  });
}

/** Version of the legal text a user-managed consent is given for (LEGAL_*_VERSION, client-owned texts). */
function consentVersion(
  type: "PHOTO_PROCESSING" | "MARKETING" | "FRIENDS_AI",
  env: { LEGAL_PHOTO_PROCESSING_VERSION: string; LEGAL_MARKETING_VERSION: string; LEGAL_FRIENDS_AI_VERSION: string }
): string {
  if (type === "PHOTO_PROCESSING") return env.LEGAL_PHOTO_PROCESSING_VERSION;
  if (type === "FRIENDS_AI") return env.LEGAL_FRIENDS_AI_VERSION;
  return env.LEGAL_MARKETING_VERSION;
}
