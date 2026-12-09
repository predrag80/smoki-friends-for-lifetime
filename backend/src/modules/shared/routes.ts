import {
  createSharedMomentRequestSchema,
  fitsSharedPhoto,
  getAge,
  GENERATION_WINDOW_MS,
  INVITES_PER_DAY,
  inviteFriendRequestSchema,
  isSharedMomentUnlocked,
  maskEmail,
  MAX_SHARED_FRIENDS,
  SHARED_GENERATIONS_PER_DAY,
  tokenRequestSchema,
  type AppLocale,
  type InviteFriendResponse,
  type InvitePreview
} from "@sffl/shared";
import { Prisma } from "@prisma/client";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from "fastify";

import { getEnv } from "../../config/env.js";
import { generateToken, hashToken } from "../../lib/crypto.js";
import { lockKey } from "../../lib/locks.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { deleteObjects } from "../../lib/storage.js";
import { recordRejection, recordStat } from "../../lib/stats.js";
import { limits, takeLimit } from "../../lib/throttle.js";
import { loadMe } from "../auth/load-me.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { onSharedMomentDeleted } from "../films/data.js";
import { aiCapReachedInTx, aiGuard } from "../generation/ai-guard.js";
import {
  afterMemberLeft,
  countManualSharedJobs,
  countPeriodsWithPhoto,
  enqueueSharedPhoto,
  latestSourcePhoto,
  loadMembers,
  loadSharingPerson
} from "./data.js";
import { inviteAcceptedMessage, sharedInviteMessage } from "./emails.js";
import {
  checkSharedChoice,
  displayName,
  fitsGroup,
  inviteLinkAnswer,
  isAddressedTo,
  isOpenInvite,
  sceneTitle,
  slotsLeft
} from "./service.js";

function fail(reply: FastifyReply, status: number, error: string) {
  reply.log.info({ status, code: error }, "Shared moment request rejected");
  recordRejection(error);
  return reply.code(status).send({ error });
}

const strictRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

const inviteInclude = {
  sharedMoment: {
    include: {
      owner: { select: { id: true, username: true, email: true, locale: true, deletedAt: true } },
      scene: { include: { translations: true } },
      participants: { select: { userId: true } }
    }
  }
} satisfies Prisma.SharedInviteInclude;

type InviteWithMoment = Prisma.SharedInviteGetPayload<{ include: typeof inviteInclude }>;

type AcceptResult = { status: number; error: string } | { status: 200; sharedMomentId: string };

/** Joins the friend to the photo and queues a new photo with everyone who accepted. */
async function acceptInvite(invite: InviteWithMoment, userId: string, log: FastifyBaseLogger): Promise<AcceptResult> {
  const moment = invite.sharedMoment;
  if (invite.inviteeUserId && invite.inviteeUserId !== userId) return { status: 404, error: "INVITE_NOT_FOUND" };
  if (moment.owner.deletedAt) return { status: 409, error: "INVITE_CLOSED" };
  if (invite.status !== "PENDING") return { status: 409, error: "INVITE_CLOSED" };
  if (invite.expiresAt <= new Date()) {
    await prisma.sharedInvite.update({ where: { id: invite.id }, data: { status: "EXPIRED", email: null } });
    return { status: 410, error: "INVITE_EXPIRED" };
  }
  if (moment.ownerId === userId) return { status: 422, error: "INVITE_SELF" };
  if (moment.participants.some((participant) => participant.userId === userId)) {
    return { status: 409, error: "ALREADY_PARTICIPANT" };
  }
  if (moment.participants.length >= MAX_SHARED_FRIENDS) return { status: 409, error: "FRIEND_LIMIT_REACHED" };

  if (!(await loadMe(userId)).readiness.canCreate) return { status: 403, error: "INVITE_NEEDS_READY" };
  if (!(await latestSourcePhoto(userId))) return { status: 409, error: "INVITE_NEEDS_PHOTO" };
  const guard = await aiGuard(userId, { checkCap: true });
  if (guard) return { status: guard.status, error: guard.code };

  const candidate = await loadSharingPerson(userId);
  // The friend cannot fix these; the owner sees the reason next to the invite.
  const ageProblem = !fitsGroup(candidate, await loadMembers(moment.id))
    ? "INVITE_AGE_RULE"
    : !fitsSharedPhoto(moment.period, candidate.age, moment.targetAge, moment.scene)
      ? "INVITE_PERIOD_AGE"
      : null;
  if (ageProblem) {
    await prisma.sharedInvite.update({ where: { id: invite.id }, data: { problem: ageProblem } });
    return { status: 422, error: "INVITE_CANNOT_JOIN" };
  }

  // The checks above are repeated under a lock on the shared moment: two people accepting at the same moment (a link
  // in a group chat) must not both pass, or an unrelated adult and a minor, or more than four friends, end up together.
  const outcome = await prisma.$transaction(async (tx) => {
    await lockKey(tx, `shared:${moment.id}`);
    const members = await loadMembers(moment.id, tx);
    if (members.some((member) => member.id === userId)) return { status: 409, error: "ALREADY_PARTICIPANT" } as const;
    const friends = await tx.sharedParticipant.count({ where: { sharedMomentId: moment.id } });
    if (friends >= MAX_SHARED_FRIENDS) return { status: 409, error: "FRIEND_LIMIT_REACHED" } as const;
    if (!fitsGroup(candidate, members)) {
      await tx.sharedInvite.update({ where: { id: invite.id }, data: { problem: "INVITE_AGE_RULE" } });
      return { status: 422, error: "INVITE_CANNOT_JOIN" } as const;
    }
    // Checked before the invite is claimed: a refusal must leave the invite open.
    if (await aiCapReachedInTx(tx, 1)) return { status: 429, error: "AI_DAILY_CAP_REACHED" } as const;
    // Only one acceptance per invite, even if the link is opened twice at the same time.
    const claimed = await tx.sharedInvite.updateMany({
      where: { id: invite.id, status: "PENDING" },
      data: { status: "ACCEPTED", respondedAt: new Date(), email: null, inviteeUserId: userId }
    });
    if (claimed.count === 0) return { status: 409, error: "INVITE_CLOSED" } as const;
    await tx.sharedParticipant.create({ data: { sharedMomentId: moment.id, userId } });
    await enqueueSharedPhoto(tx, moment, { manual: false });
    return null;
  });
  if (outcome) return outcome;

  const friend = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, email: true } });
  await sendMail(
    inviteAcceptedMessage(moment.owner.locale, moment.owner.email, `${getEnv().APP_URL}/people`, displayName(friend)),
    log
  );
  void recordStat("invite.accepted");
  return { status: 200, sharedMomentId: moment.id };
}

async function closeInvite(inviteId: string, status: "DECLINED" | "CANCELED") {
  await prisma.sharedInvite.updateMany({
    where: { id: inviteId, status: "PENDING" },
    data: { status, respondedAt: new Date(), email: null }
  });
}

/** Public: what the invite link shows before signing in (token in the body, never in the URL log). */
async function publicInviteRoutes(app: FastifyInstance) {
  app.post("/shared/invite/lookup", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const invite = await prisma.sharedInvite.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
      include: inviteInclude
    });
    if (!invite || invite.sharedMoment.owner.deletedAt) return fail(reply, 404, "INVITE_NOT_FOUND");

    const expired = invite.status === "PENDING" && invite.expiresAt <= new Date();
    const preview: InvitePreview = {
      from: displayName(invite.sharedMoment.owner),
      sceneTitle: sceneTitle(invite.sharedMoment.scene, invite.sharedMoment.owner.locale),
      period: invite.sharedMoment.period,
      targetAge: invite.sharedMoment.targetAge,
      status: expired ? "EXPIRED" : invite.status,
      expiresAt: invite.expiresAt.toISOString(),
      channel: invite.channel,
      sentTo: invite.channel === "EMAIL" && invite.email ? maskEmail(invite.email) : null
    };
    return reply.send(preview);
  });
}

async function memberRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /**
   * Starts the user's shared moment (one per user) once one story has all three photos: period, scene and, for Juče
   * and Jednog dana, the age everyone will have on the photo.
   */
  app.post("/shared", async (request, reply) => {
    const parsed = createSharedMomentRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const userId = getUserId(request);
    if (!(await loadMe(userId)).readiness.canCreate) return fail(reply, 403, "NOT_READY");
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { username: true, birthMonth: true, birthYear: true }
    });
    if (!user.username) return fail(reply, 409, "USERNAME_REQUIRED");
    if (!isSharedMomentUnlocked(await countPeriodsWithPhoto(userId))) return fail(reply, 403, "SHARED_LOCKED");
    const guard = await aiGuard(userId, { checkCap: false });
    if (guard) return fail(reply, guard.status, guard.code);

    const scene = await prisma.scene.findUnique({ where: { id: parsed.data.sceneId } });
    const { period } = parsed.data;
    const choice = checkSharedChoice({
      period,
      ownerAge: getAge({ month: user.birthMonth, year: user.birthYear }),
      targetAge: parsed.data.targetAge,
      scene
    });
    if ("error" in choice || !scene) return fail(reply, 422, "error" in choice ? choice.error : "SCENE_NOT_AVAILABLE");

    try {
      const moment = await prisma.sharedMoment.create({
        data: { ownerId: userId, sceneId: scene.id, period, targetAge: choice.targetAge }
      });
      void recordStat("shared.created", { dimension: period });
      return reply.code(201).send({ id: moment.id });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return fail(reply, 409, "SHARED_EXISTS");
      }
      throw error;
    }
  });

  /** Deletes the user's own shared moment with its photo and invites (e.g. to start over with another scene). */
  app.delete("/shared", async (request, reply) => {
    const userId = getUserId(request);
    const moment = await prisma.sharedMoment.findUnique({ where: { ownerId: userId }, include: { photoAsset: true } });
    if (!moment) return fail(reply, 404, "SHARED_NOT_FOUND");

    const filmKeys = await prisma.$transaction(async (tx) => {
      await tx.generationJob.updateMany({
        where: { sharedMomentId: moment.id, status: "QUEUED" },
        data: { status: "CANCELED", finishedAt: new Date(), errorCode: "SHARED_DELETED" }
      });
      // The group film goes, and the photo leaves every master film it was in.
      const keys = await onSharedMomentDeleted(tx, moment.id);
      await tx.sharedMoment.delete({ where: { id: moment.id } });
      if (moment.photoAsset) await tx.mediaAsset.delete({ where: { id: moment.photoAsset.id } });
      return keys;
    });
    await deleteObjects([...(moment.photoAsset ? [moment.photoAsset.storageKey] : []), ...filmKeys]).catch(() => undefined);
    return reply.code(204).send();
  });

  /** Invites a friend by email or username; the link is sent by email in both cases. */
  app.post("/shared/invites", { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const parsed = inviteFriendRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const env = getEnv();
    const userId = getUserId(request);
    const now = new Date();
    const moment = await prisma.sharedMoment.findUnique({
      where: { ownerId: userId },
      include: {
        owner: { select: { username: true, email: true } },
        scene: { include: { translations: true } },
        participants: { select: { userId: true } },
        invites: true
      }
    });
    if (!moment) return fail(reply, 404, "SHARED_NOT_FOUND");

    const recent = moment.invites.filter((invite) => invite.createdAt.getTime() > now.getTime() - GENERATION_WINDOW_MS);
    if (recent.length >= INVITES_PER_DAY) return fail(reply, 429, "INVITE_LIMIT_REACHED");
    const open = moment.invites.filter((invite) => isOpenInvite(invite, now));
    if (slotsLeft(moment.participants.length, open.length) === 0) return fail(reply, 409, "FRIEND_LIMIT_REACHED");

    let invitee: { id: string; email: string; locale: AppLocale } | null = null;
    // Null for a link invite: the owner shares the link through Viber, WhatsApp, SMS…, nothing is emailed.
    let toEmail: string | null = null;
    if ("username" in parsed.data) {
      const found = await prisma.user.findFirst({
        where: { username: parsed.data.username, deletedAt: null },
        select: { id: true, email: true, locale: true }
      });
      if (!found) return fail(reply, 404, "USER_NOT_FOUND");
      if (found.id === userId) return fail(reply, 422, "INVITE_SELF");
      if (moment.participants.some((participant) => participant.userId === found.id)) {
        return fail(reply, 409, "ALREADY_PARTICIPANT");
      }
      if (open.some((invite) => invite.inviteeUserId === found.id)) return fail(reply, 409, "ALREADY_INVITED");
      // The age rules are checked now for usernames; for an email they are checked when the invite is accepted,
      // so an invite never reveals whether an address has an account. One answer for both rules, so a username
      // invite does not tell whether that person is a minor or how old they are.
      const candidate = await loadSharingPerson(found.id);
      const fits =
        fitsGroup(candidate, await loadMembers(moment.id)) &&
        fitsSharedPhoto(moment.period, candidate.age, moment.targetAge, moment.scene);
      if (!fits) return fail(reply, 422, "INVITE_NOT_POSSIBLE");
      invitee = found;
      toEmail = found.email;
    } else if ("email" in parsed.data) {
      const email = parsed.data.email;
      if (email === moment.owner.email) return fail(reply, 422, "INVITE_SELF");
      if (open.some((invite) => invite.email === email)) return fail(reply, 409, "ALREADY_INVITED");
      toEmail = email;
    }
    // A link invite is checked like an email invite: the age rules when someone accepts it.
    const channel = invitee ? "USERNAME" : toEmail ? "EMAIL" : "LINK";

    // Per owner as well: deleting the shared moment and starting a new one must not start the count again.
    if (!(await takeLimit(limits.invites(userId, INVITES_PER_DAY)))) return fail(reply, 429, "INVITE_LIMIT_REACHED");

    const token = generateToken();
    // Counted again under a lock on the shared moment: parallel requests must not open more invites than places.
    const invite = await prisma.$transaction(async (tx) => {
      await lockKey(tx, `shared:${moment.id}`);
      const friends = await tx.sharedParticipant.count({ where: { sharedMomentId: moment.id } });
      const invites = await tx.sharedInvite.findMany({
        where: { sharedMomentId: moment.id },
        select: { status: true, expiresAt: true, createdAt: true }
      });
      const today = invites.filter((item) => item.createdAt.getTime() > now.getTime() - GENERATION_WINDOW_MS);
      if (today.length >= INVITES_PER_DAY) return "INVITE_LIMIT_REACHED" as const;
      if (slotsLeft(friends, invites.filter((item) => isOpenInvite(item, now)).length) === 0) {
        return "FRIEND_LIMIT_REACHED" as const;
      }
      return tx.sharedInvite.create({
        data: {
          sharedMomentId: moment.id,
          channel,
          email: channel === "EMAIL" ? toEmail : null,
          inviteeUserId: invitee?.id ?? null,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + env.INVITE_TTL_HOURS * 60 * 60 * 1000)
        }
      });
    });
    if (invite === "INVITE_LIMIT_REACHED") return fail(reply, 429, invite);
    if (invite === "FRIEND_LIMIT_REACHED") return fail(reply, 409, invite);

    const url = `${env.APP_URL}/invite?token=${encodeURIComponent(token)}`;
    if (toEmail) {
      const locale = invitee?.locale ?? "sr";
      await sendMail(
        sharedInviteMessage(locale, toEmail, url, {
          from: displayName(moment.owner),
          scene: sceneTitle(moment.scene, locale),
          hours: env.INVITE_TTL_HOURS,
          period: moment.period,
          targetAge: moment.targetAge
        }),
        request.log
      );
    }
    void recordStat("invite.sent", { dimension: invite.channel });
    // The link is shown once (the token is stored hashed); a lost link is replaced by a new invite.
    const answer: InviteFriendResponse = { id: invite.id, url: channel === "LINK" ? url : null };
    return reply.code(201).send(answer);
  });

  /** The owner withdraws an invite that was not answered yet. */
  app.delete<{ Params: { id: string } }>("/shared/invites/:id", async (request, reply) => {
    const invite = await prisma.sharedInvite.findFirst({
      where: { id: request.params.id, sharedMoment: { ownerId: getUserId(request) } }
    });
    if (!invite) return fail(reply, 404, "INVITE_NOT_FOUND");
    await closeInvite(invite.id, "CANCELED");
    return reply.code(204).send();
  });

  /** Accept or decline an invite shown in the app (addressed to this account or its email). */
  app.post<{ Params: { id: string; action: string } }>("/shared/invites/:id/:action", async (request, reply) => {
    const { action } = request.params;
    if (action !== "accept" && action !== "decline") return fail(reply, 404, "NOT_FOUND");
    const userId = getUserId(request);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true }
    });
    const invite = await prisma.sharedInvite.findUnique({ where: { id: request.params.id }, include: inviteInclude });
    if (!invite || !isAddressedTo(invite, user)) return fail(reply, 404, "INVITE_NOT_FOUND");

    if (action === "decline") {
      await closeInvite(invite.id, "DECLINED");
      return reply.code(204).send();
    }
    const result = await acceptInvite(invite, userId, request.log);
    if ("error" in result) return fail(reply, result.status, result.error);
    return reply.send({ sharedMomentId: result.sharedMomentId });
  });

  /** Accept or decline from the invite link (the token is the proof; signing in is required). */
  app.post<{ Params: { action: string } }>("/shared/invite/:action", { config: strictRateLimit }, async (request, reply) => {
    const { action } = request.params;
    if (action !== "accept" && action !== "decline") return fail(reply, 404, "NOT_FOUND");
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const userId = getUserId(request);
    const invite = await prisma.sharedInvite.findUnique({
      where: { tokenHash: hashToken(parsed.data.token) },
      include: inviteInclude
    });
    if (!invite) return fail(reply, 404, "INVITE_NOT_FOUND");
    if (action === "accept" && invite.sharedMoment.ownerId === userId) return fail(reply, 422, "INVITE_SELF");
    const viewer = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true }
    });
    // An email invite belongs to that address: a forwarded email or copied link must not bring someone else in.
    const answer = inviteLinkAnswer(invite, viewer);
    if (answer === "INVITE_NOT_FOUND") return fail(reply, 404, answer);
    if (answer !== "OK") return fail(reply, 403, answer);

    if (action === "decline") {
      // A link shared in a group chat stays open for the others: declining only takes it away for this person (the
      // app forgets it). Email and username invites belong to one person and are closed.
      if (invite.channel !== "LINK") await closeInvite(invite.id, "DECLINED");
      return reply.code(204).send();
    }
    const result = await acceptInvite(invite, userId, request.log);
    if ("error" in result) return fail(reply, result.status, result.error);
    return reply.send({ sharedMomentId: result.sharedMomentId });
  });

  /**
   * The owner removes a friend from the photo (decided 2026-12-07), e.g. when someone else accepted a link invite. The
   * photo with their face is removed and made again without them, as when a friend leaves.
   */
  app.delete<{ Params: { id: string } }>("/shared/participants/:id", async (request, reply) => {
    const participant = await prisma.sharedParticipant.findFirst({
      where: { id: request.params.id, sharedMoment: { ownerId: getUserId(request) } },
      select: { id: true, userId: true, sharedMomentId: true }
    });
    if (!participant) return fail(reply, 404, "SHARED_NOT_FOUND");

    const keys = await prisma.$transaction(async (tx) => {
      await tx.sharedParticipant.delete({ where: { id: participant.id } });
      return afterMemberLeft(tx, participant.sharedMomentId, participant.userId);
    });
    await deleteObjects(keys).catch(() => undefined);
    request.log.info("Friend removed from a shared photo by the owner");
    return reply.code(204).send();
  });

  /** A friend leaves someone's shared photo; the photo with their face is removed and made again without them. */
  app.post<{ Params: { id: string } }>("/shared/:id/leave", async (request, reply) => {
    const userId = getUserId(request);
    const sharedMomentId = request.params.id;
    const membership = await prisma.sharedParticipant.findUnique({
      where: { sharedMomentId_userId: { sharedMomentId, userId } }
    });
    if (!membership) return fail(reply, 404, "SHARED_NOT_FOUND");

    const keys = await prisma.$transaction(async (tx) => {
      await tx.sharedParticipant.delete({ where: { id: membership.id } });
      return afterMemberLeft(tx, sharedMomentId, userId);
    });
    await deleteObjects(keys).catch(() => undefined);
    return reply.code(204).send();
  });

  /** The owner asks for a new photo with the same people (daily limit; acceptances regenerate for free). */
  app.post("/shared/regenerate", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const userId = getUserId(request);
    if (!(await loadMe(userId)).readiness.canCreate) return fail(reply, 403, "NOT_READY");
    const moment = await prisma.sharedMoment.findUnique({
      where: { ownerId: userId },
      include: {
        participants: { select: { id: true } },
        jobs: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } }
      }
    });
    if (!moment) return fail(reply, 404, "SHARED_NOT_FOUND");
    if (moment.participants.length === 0) return fail(reply, 409, "SHARED_NEEDS_FRIEND");
    const latest = moment.jobs[0];
    if (latest && (latest.status === "QUEUED" || latest.status === "IN_PROGRESS")) {
      return fail(reply, 409, "GENERATION_IN_PROGRESS");
    }
    if ((await countManualSharedJobs(userId)) >= SHARED_GENERATIONS_PER_DAY) {
      return fail(reply, 429, "DAILY_LIMIT_REACHED");
    }
    const guard = await aiGuard(userId, { checkCap: true });
    if (guard) return fail(reply, guard.status, guard.code);

    // Checked again under a lock: parallel requests must not queue more group photos than the limit allows.
    const blocked = await prisma.$transaction(async (tx) => {
      await lockKey(tx, `shared:${moment.id}`);
      const current = await tx.generationJob.findFirst({
        where: { sharedMomentId: moment.id },
        orderBy: { createdAt: "desc" },
        select: { status: true }
      });
      if (current && (current.status === "QUEUED" || current.status === "IN_PROGRESS")) return "GENERATION_IN_PROGRESS";
      if ((await countManualSharedJobs(userId, new Date(), tx)) >= SHARED_GENERATIONS_PER_DAY) {
        return "DAILY_LIMIT_REACHED";
      }
      if (await aiCapReachedInTx(tx, 1)) return "AI_DAILY_CAP_REACHED";
      await enqueueSharedPhoto(tx, moment, { manual: true });
      return null;
    });
    if (blocked) return fail(reply, blocked === "GENERATION_IN_PROGRESS" ? 409 : 429, blocked);
    return reply.code(202).send({ id: moment.id });
  });
}

export async function sharedRoutes(app: FastifyInstance) {
  await app.register(publicInviteRoutes);
  await app.register(memberRoutes);
}
