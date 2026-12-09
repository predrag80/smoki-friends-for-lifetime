import {
  canShareMoment,
  friendPair,
  GENERATION_WINDOW_MS,
  INVITES_PER_DAY,
  maskEmail,
  MAX_FRIENDS,
  tokenRequestSchema,
  inviteFriendRequestSchema,
  type AppLocale,
  type FriendAcceptResponse,
  type FriendInvitePreview,
  type InviteFriendResponse
} from "@sffl/shared";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from "fastify";

import { getEnv } from "../../config/env.js";
import { generateToken, hashToken } from "../../lib/crypto.js";
import { lockKey } from "../../lib/locks.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { recordRejection, recordStat } from "../../lib/stats.js";
import { limits, takeLimit } from "../../lib/throttle.js";
import { loadMe } from "../auth/load-me.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { loadSharingPerson } from "../shared/data.js";
import { displayName, inviteLinkAnswer, isAddressedTo } from "../shared/service.js";
import { separateOnGroupStories } from "../story/participants.js";
import { areFriends, countOpenInvites, filmReadiness, friendIds, loadFriendsView } from "./data.js";
import { friendAcceptedMessage, friendInviteMessage } from "./emails.js";

function fail(reply: FastifyReply, status: number, error: string) {
  reply.log.info({ status, code: error }, "Friends request rejected");
  recordRejection(error);
  return reply.code(status).send({ error });
}

const strictRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

const inviteInclude = {
  inviter: { select: { id: true, username: true, email: true, locale: true, deletedAt: true } }
} as const;

type FriendInviteRow = NonNullable<Awaited<ReturnType<typeof findInvite>>>;
type AcceptResult = { status: number; error: string } | { status: 200; answer: FriendAcceptResponse };

function findInvite(where: { tokenHash: string } | { id: string }) {
  return prisma.friendInvite.findUnique({ where, include: inviteInclude });
}

/**
 * Connects the person accepting with the inviter. The checks run again under a lock on both circles, so parallel
 * acceptances cannot pass the limits or the age rule together. Who could not connect gets one answer for every reason
 * (FRIEND_NOT_POSSIBLE); the inviter sees the reason next to the invite.
 */
async function acceptInvite(invite: FriendInviteRow, userId: string, log: FastifyBaseLogger): Promise<AcceptResult> {
  const inviter = invite.inviter;
  if (inviter.id === userId) return { status: 422, error: "INVITE_SELF" };
  if (inviter.deletedAt || invite.status !== "PENDING") return { status: 409, error: "INVITE_CLOSED" };
  if (invite.expiresAt <= new Date()) {
    await prisma.friendInvite.update({ where: { id: invite.id }, data: { status: "EXPIRED", email: null } });
    return { status: 410, error: "INVITE_EXPIRED" };
  }
  const me = await loadMe(userId);
  if (!me.user.emailVerified) return { status: 403, error: "INVITE_NEEDS_READY" };

  const outcome = await prisma.$transaction(async (tx) => {
    for (const id of [inviter.id, userId].sort()) await lockKey(tx, `friends:${id}`);
    if (await areFriends(inviter.id, userId, tx)) return { status: 409, error: "ALREADY_FRIENDS" } as const;
    const [inviterPerson, mePerson] = [await loadSharingPerson(inviter.id, tx), await loadSharingPerson(userId, tx)];
    if (!canShareMoment(inviterPerson, mePerson)) {
      await tx.friendInvite.update({ where: { id: invite.id }, data: { problem: "INVITE_AGE_RULE" } });
      return { status: 422, error: "FRIEND_NOT_POSSIBLE" } as const;
    }
    // The invite already holds the inviter's place; the person accepting needs a free one.
    const [inviterFriends, myFriends, myOpen] = [
      (await friendIds(inviter.id, tx)).length,
      (await friendIds(userId, tx)).length,
      await countOpenInvites(userId, new Date(), tx)
    ];
    if (inviterFriends >= MAX_FRIENDS || myFriends + myOpen >= MAX_FRIENDS) {
      return { status: 409, error: "FRIENDS_LIMIT_REACHED" } as const;
    }
    const claimed = await tx.friendInvite.updateMany({
      where: { id: invite.id, status: "PENDING" },
      data: { status: "ACCEPTED", respondedAt: new Date(), email: null, inviteeUserId: userId }
    });
    if (claimed.count === 0) return { status: 409, error: "INVITE_CLOSED" } as const;
    await tx.friendship.create({ data: { ...friendPair(inviter.id, userId), invitedById: inviter.id } });
    return null;
  });
  if (outcome) return outcome;

  const friend = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, email: true } });
  await sendMail(friendAcceptedMessage(inviter.locale, inviter.email, `${getEnv().APP_URL}/people`, displayName(friend)), log);
  void recordStat("friend.connected");
  const ready = await filmReadiness([inviter.id]);
  return {
    status: 200,
    answer: {
      friend: {
        userId: inviter.id,
        name: displayName(inviter),
        ready: ready.get(inviter.id) ?? false,
        since: new Date().toISOString()
      }
    }
  };
}

async function declineInvite(invite: FriendInviteRow): Promise<void> {
  // A link shared in a group chat stays open for the others: declining only takes it away for this person.
  if (invite.channel === "LINK") return;
  await prisma.friendInvite.updateMany({
    where: { id: invite.id, status: "PENDING" },
    data: { status: "DECLINED", respondedAt: new Date(), email: null }
  });
}

/** Public: the preview of an invite link, without signing in. */
async function publicFriendInviteRoutes(app: FastifyInstance) {
  app.post("/friends/invite/lookup", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });
    const invite = await findInvite({ tokenHash: hashToken(parsed.data.token) });
    if (!invite || invite.inviter.deletedAt) return fail(reply, 404, "INVITE_NOT_FOUND");
    const expired = invite.status === "PENDING" && invite.expiresAt <= new Date();
    const preview: FriendInvitePreview = {
      from: displayName(invite.inviter),
      status: expired ? "EXPIRED" : invite.status,
      expiresAt: invite.expiresAt.toISOString(),
      channel: invite.channel,
      sentTo: invite.channel === "EMAIL" && invite.email ? maskEmail(invite.email) : null
    };
    return reply.send(preview);
  });
}

async function memberFriendRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** "Moj krug prijatelja". */
  app.get("/friends", async (request) => loadFriendsView(getUserId(request)));

  /** Invites someone to connect, by email, username or a one-time link (Viber, WhatsApp, SMS…). */
  app.post("/friends/invites", { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const parsed = inviteFriendRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });
    const env = getEnv();
    const userId = getUserId(request);
    const me = await loadMe(userId);
    if (!me.readiness.canCreate) return fail(reply, 403, "NOT_READY");
    const now = new Date();

    let invitee: { id: string; email: string; locale: AppLocale } | null = null;
    let toEmail: string | null = null;
    if ("username" in parsed.data) {
      const found = await prisma.user.findFirst({
        where: { username: parsed.data.username, deletedAt: null },
        select: { id: true, email: true, locale: true }
      });
      if (!found) return fail(reply, 404, "USER_NOT_FOUND");
      if (found.id === userId) return fail(reply, 422, "INVITE_SELF");
      if (await areFriends(userId, found.id)) return fail(reply, 409, "ALREADY_FRIENDS");
      const open = await prisma.friendInvite.count({
        where: { inviterId: userId, inviteeUserId: found.id, status: "PENDING", expiresAt: { gt: now } }
      });
      if (open > 0) return fail(reply, 409, "ALREADY_INVITED");
      // Checked now for usernames, with one answer that does not say which rule (or whose age) is the reason.
      if (!canShareMoment(await loadSharingPerson(userId), await loadSharingPerson(found.id))) {
        return fail(reply, 422, "FRIEND_INVITE_NOT_POSSIBLE");
      }
      invitee = found;
      toEmail = found.email;
    } else if ("email" in parsed.data) {
      const email = parsed.data.email;
      if (email === me.user.email) return fail(reply, 422, "INVITE_SELF");
      const open = await prisma.friendInvite.count({
        where: { inviterId: userId, email, status: "PENDING", expiresAt: { gt: now } }
      });
      if (open > 0) return fail(reply, 409, "ALREADY_INVITED");
      toEmail = email;
    }
    const channel = invitee ? "USERNAME" : toEmail ? "EMAIL" : "LINK";
    if (!(await takeLimit(limits.invites(userId, INVITES_PER_DAY)))) return fail(reply, 429, "INVITE_LIMIT_REACHED");

    const token = generateToken();
    // Counted again under a lock: parallel requests must not open more invites than places or the daily limit.
    const invite = await prisma.$transaction(async (tx) => {
      await lockKey(tx, `friends:${userId}`);
      const sentToday = await tx.friendInvite.count({
        where: { inviterId: userId, createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) } }
      });
      if (sentToday >= INVITES_PER_DAY) return "INVITE_LIMIT_REACHED" as const;
      const places = (await friendIds(userId, tx)).length + (await countOpenInvites(userId, now, tx));
      if (places >= MAX_FRIENDS) return "FRIENDS_LIMIT_REACHED" as const;
      return tx.friendInvite.create({
        data: {
          inviterId: userId,
          channel,
          email: channel === "EMAIL" ? toEmail : null,
          inviteeUserId: invitee?.id ?? null,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + env.INVITE_TTL_HOURS * 60 * 60 * 1000)
        }
      });
    });
    if (invite === "INVITE_LIMIT_REACHED") return fail(reply, 429, invite);
    if (invite === "FRIENDS_LIMIT_REACHED") return fail(reply, 409, invite);

    const url = `${env.APP_URL}/invite?token=${encodeURIComponent(token)}`;
    if (toEmail) {
      const from = displayName({ username: me.user.username, email: me.user.email });
      await sendMail(
        friendInviteMessage(invitee?.locale ?? "sr", toEmail, url, { from, hours: env.INVITE_TTL_HOURS }),
        request.log
      );
    }
    void recordStat("friend.invited", { dimension: channel });
    // The link is shown once (the token is stored hashed); a lost link is replaced by a new invite.
    const answer: InviteFriendResponse = { id: invite.id, url: channel === "LINK" ? url : null };
    return reply.code(201).send(answer);
  });

  /** The inviter withdraws an invite that was not answered yet. */
  app.delete<{ Params: { id: string } }>("/friends/invites/:id", async (request, reply) => {
    const closed = await prisma.friendInvite.updateMany({
      where: { id: request.params.id, inviterId: getUserId(request), status: "PENDING" },
      data: { status: "CANCELED", respondedAt: new Date(), email: null }
    });
    if (closed.count === 0) return fail(reply, 404, "INVITE_NOT_FOUND");
    return reply.code(204).send();
  });

  /** Accept or decline an invite shown in the app (addressed to this account or its verified email). */
  app.post<{ Params: { id: string; action: string } }>("/friends/invites/:id/:action", async (request, reply) => {
    const { action } = request.params;
    if (action !== "accept" && action !== "decline") return fail(reply, 404, "NOT_FOUND");
    const userId = getUserId(request);
    const viewer = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true }
    });
    const invite = await findInvite({ id: request.params.id });
    if (!invite || !isAddressedTo(invite, viewer)) return fail(reply, 404, "INVITE_NOT_FOUND");
    if (action === "decline") {
      await declineInvite(invite);
      return reply.code(204).send();
    }
    const result = await acceptInvite(invite, userId, request.log);
    if ("error" in result) return fail(reply, result.status, result.error);
    return reply.send(result.answer);
  });

  /** Accept or decline from the invite link (the token is the proof; signing in is required). */
  app.post<{ Params: { action: string } }>("/friends/invite/:action", { config: strictRateLimit }, async (request, reply) => {
    const { action } = request.params;
    if (action !== "accept" && action !== "decline") return fail(reply, 404, "NOT_FOUND");
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });
    const userId = getUserId(request);
    const invite = await findInvite({ tokenHash: hashToken(parsed.data.token) });
    if (!invite) return fail(reply, 404, "INVITE_NOT_FOUND");
    if (action === "accept" && invite.inviterId === userId) return fail(reply, 422, "INVITE_SELF");
    const viewer = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true }
    });
    // An email invite belongs to that address: a forwarded email or copied link must not connect someone else.
    const answer = inviteLinkAnswer(invite, viewer);
    if (answer === "INVITE_NOT_FOUND") return fail(reply, 404, answer);
    if (answer !== "OK") return fail(reply, 403, answer);
    if (action === "decline") {
      await declineInvite(invite);
      return reply.code(204).send();
    }
    const result = await acceptInvite(invite, userId, request.log);
    if ("error" in result) return fail(reply, result.status, result.error);
    return reply.send(result.answer);
  });

  /** Ends a friendship (either of the two may). */
  app.delete<{ Params: { userId: string } }>("/friends/:userId", async (request, reply) => {
    const userId = getUserId(request);
    const removed = await prisma.friendship.deleteMany({ where: friendPair(userId, request.params.userId) });
    if (removed.count === 0) return fail(reply, 404, "NOT_FRIENDS");
    // No new films together, and each leaves the films the other made (open client question 5; our proposal).
    await separateOnGroupStories(userId, request.params.userId, request.log);
    void recordStat("friend.removed");
    return reply.code(204).send();
  });
}

export async function friendRoutes(app: FastifyInstance) {
  await app.register(publicFriendInviteRoutes);
  await app.register(memberFriendRoutes);
}

