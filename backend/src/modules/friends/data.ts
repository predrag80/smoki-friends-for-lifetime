import {
  friendPair,
  friendPlacesLeft,
  GENERATION_WINDOW_MS,
  getAccountReadiness,
  getAge,
  INVITES_PER_DAY,
  maskEmail,
  requiresGuardianConsent,
  type FriendsResponse,
  type MarketCode
} from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { prisma } from "../../lib/prisma.js";
import { addressedToFilter, displayName, isOpenInvite } from "../shared/service.js";

type Db = Prisma.TransactionClient | typeof prisma;

/** How long answered or expired invites stay in the inviter's list. */
const INVITE_HISTORY_MS = 7 * 24 * 60 * 60 * 1000;

const otherSelect = { id: true, username: true, email: true, deletedAt: true } as const;

/** The user's friends (accounts not deleted), with when they connected. */
export async function loadFriendships(userId: string, db: Db = prisma) {
  const rows = await db.friendship.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, userAId: true, userA: { select: otherSelect }, userB: { select: otherSelect } }
  });
  return rows
    .map((row) => ({ since: row.createdAt, friend: row.userAId === userId ? row.userB : row.userA }))
    .filter((row) => !row.friend.deletedAt);
}

export async function friendIds(userId: string, db: Db = prisma): Promise<string[]> {
  return (await loadFriendships(userId, db)).map((row) => row.friend.id);
}

export async function areFriends(a: string, b: string, db: Db = prisma): Promise<boolean> {
  return (await db.friendship.count({ where: friendPair(a, b) })) > 0;
}

/** Open invites the user sent (they take a place in the circle until answered or expired). */
export async function countOpenInvites(userId: string, now = new Date(), db: Db = prisma): Promise<number> {
  return db.friendInvite.count({ where: { inviterId: userId, status: "PENDING", expiresAt: { gt: now } } });
}

/**
 * Who can be chosen for a film: account ready (verified email, guardian when needed, photo consent), a face photo and
 * the consent that friends may make AI films with them (FRIENDS_AI). One query for the whole circle.
 */
export async function filmReadiness(userIds: string[], db: Db = prisma, now = new Date()): Promise<Map<string, boolean>> {
  if (userIds.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: userIds }, deletedAt: null },
    select: {
      id: true,
      emailVerifiedAt: true,
      birthMonth: true,
      birthYear: true,
      market: true,
      guardianConsent: { select: { confirmedAt: true } },
      consents: { where: { revokedAt: null }, select: { type: true } },
      mediaAssets: { where: { kind: "SOURCE_PHOTO", deletedAt: null }, select: { id: true }, take: 1 }
    }
  });
  return new Map(users.map((user) => [user.id, isReadyForFilms(user, now)]));
}

export function isReadyForFilms(
  user: {
    emailVerifiedAt: Date | null;
    birthMonth: number;
    birthYear: number;
    market: MarketCode;
    guardianConsent: { confirmedAt: Date | null } | null;
    consents: { type: string }[];
    mediaAssets: unknown[];
  },
  now = new Date()
): boolean {
  const consents = new Set(user.consents.map((consent) => consent.type));
  const age = getAge({ month: user.birthMonth, year: user.birthYear }, now);
  const readiness = getAccountReadiness({
    emailVerified: Boolean(user.emailVerifiedAt),
    guardianRequired: requiresGuardianConsent(age, user.market),
    guardianConfirmed: Boolean(user.guardianConsent?.confirmedAt),
    photoConsent: consents.has("PHOTO_PROCESSING")
  });
  return readiness.canCreate && user.mediaAssets.length > 0 && consents.has("FRIENDS_AI");
}

/** "Moj krug prijatelja": friends, sent and incoming invites, and the places left. */
export async function loadFriendsView(userId: string, now = new Date()): Promise<FriendsResponse> {
  const viewer = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, email: true, emailVerifiedAt: true, consents: { where: { revokedAt: null, type: "FRIENDS_AI" } } }
  });
  const [friendships, sent, incoming] = await Promise.all([
    loadFriendships(userId),
    prisma.friendInvite.findMany({
      where: {
        inviterId: userId,
        status: { notIn: ["ACCEPTED", "CANCELED"] },
        createdAt: { gt: new Date(now.getTime() - INVITE_HISTORY_MS) }
      },
      orderBy: { createdAt: "desc" },
      include: { invitee: { select: { username: true } } }
    }),
    prisma.friendInvite.findMany({
      where: { status: "PENDING", expiresAt: { gt: now }, inviter: { deletedAt: null }, ...addressedToFilter(viewer) },
      orderBy: { createdAt: "desc" },
      include: { inviter: { select: { username: true, email: true } } }
    })
  ]);
  const ready = await filmReadiness(friendships.map((row) => row.friend.id), prisma, now);
  const sentToday = await prisma.friendInvite.count({
    where: { inviterId: userId, createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) } }
  });
  const open = sent.filter((invite) => isOpenInvite(invite, now)).length;
  return {
    friends: friendships.map((row) => ({
      userId: row.friend.id,
      name: displayName(row.friend),
      ready: ready.get(row.friend.id) ?? false,
      since: row.since.toISOString()
    })),
    invites: sent.map((invite) => ({
      id: invite.id,
      channel: invite.channel,
      label: invite.invitee?.username
        ? `@${invite.invitee.username}`
        : invite.email
          ? maskEmail(invite.email)
          : "",
      status: invite.status === "PENDING" && invite.expiresAt <= now ? "EXPIRED" : invite.status,
      expiresAt: invite.expiresAt.toISOString(),
      problem: invite.problem
    })),
    incoming: incoming.map((invite) => ({
      id: invite.id,
      from: displayName(invite.inviter),
      expiresAt: invite.expiresAt.toISOString()
    })),
    filmsAllowed: viewer.consents.length > 0,
    placesLeft: friendPlacesLeft(friendships.length, open),
    invitesLeft: Math.max(0, INVITES_PER_DAY - sentToday)
  };
}
