import {
  canShareMoment,
  friendPair,
  getAge,
  groupAgeRange,
  groupFrameFits,
  MAX_FILM_FRIENDS,
  sceneFitsFrame,
  type LifePeriod,
  type SmokiMoment,
  type StoryFrameRequest
} from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { prisma } from "../../lib/prisma.js";
import { filmReadiness } from "../friends/data.js";
import { loadSharingPerson } from "../shared/data.js";
import { displayName } from "../shared/service.js";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Open client question: must everyone on a film be friends with each other, or only with the author? Until the client
 * decides, everyone (the stricter rule: a person agreed to films with their friends, not with their friends' friends).
 */
export const MUTUAL_FRIENDS_REQUIRED = true;

export type GroupMember = { id: string; name: string; age: number };
export type GroupCheck =
  | { ok: true; members: GroupMember[] }
  | { ok: false; error: "FRIENDS_CONSENT_REQUIRED" | "GROUP_NOT_POSSIBLE" };

function pairsOf(ids: readonly string[]): [string, string][] {
  return ids.flatMap((a, index) => ids.slice(index + 1).map((b): [string, string] => [a, b]));
}

/**
 * Who can be on one film: the author (first) and up to MAX_FILM_FRIENDS friends, all ready for films (account, photo,
 * FRIENDS_AI consent), friends with the author (and with each other, MUTUAL_FRIENDS_REQUIRED), and allowed together by
 * the age rules for every pair (an adult with a minor only as the minor's confirmed parent). One answer for every
 * reason a friend does not fit, so the author learns nothing about a friend's age or account.
 */
export async function checkGroup(authorId: string, friendIds: readonly string[], db: Db = prisma): Promise<GroupCheck> {
  const fail = { ok: false, error: "GROUP_NOT_POSSIBLE" } as const;
  if (friendIds.length === 0 || friendIds.length > MAX_FILM_FRIENDS) return fail;
  if (friendIds.includes(authorId) || new Set(friendIds).size !== friendIds.length) return fail;
  const ids = [authorId, ...friendIds];

  const authorConsent = await db.consent.count({ where: { userId: authorId, type: "FRIENDS_AI", revokedAt: null } });
  if (authorConsent === 0) return { ok: false, error: "FRIENDS_CONSENT_REQUIRED" };
  const ready = await filmReadiness([...friendIds], db);
  if (friendIds.some((id) => !ready.get(id))) return fail;

  const pairs = MUTUAL_FRIENDS_REQUIRED ? pairsOf(ids) : friendIds.map((id): [string, string] => [authorId, id]);
  const connected = await db.friendship.count({ where: { OR: pairs.map(([a, b]) => friendPair(a, b)) } });
  if (connected !== pairs.length) return fail;

  const people = new Map<string, Awaited<ReturnType<typeof loadSharingPerson>>>();
  for (const id of ids) people.set(id, await loadSharingPerson(id, db));
  if (pairsOf(ids).some(([a, b]) => !canShareMoment(people.get(a)!, people.get(b)!))) return fail;

  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, username: true, email: true, birthMonth: true, birthYear: true }
  });
  const byId = new Map(users.map((user) => [user.id, user]));
  return {
    ok: true,
    members: ids.map((id) => {
      const user = byId.get(id)!;
      return { id, name: displayName(user), age: getAge({ month: user.birthMonth, year: user.birthYear }) };
    })
  };
}

export type GroupFrameScene = { minAge: number; maxAge: number; isActive: boolean; moment: string | null; period: string | null };

/**
 * First frame of a film with friends that cannot be made: the scene is not of this moment and period, Danas is not the
 * author's own age, or an age or scene does not fit everyone (Juče and Jednog dana: everyone the same age).
 */
export function checkGroupFrames(
  moment: SmokiMoment,
  frames: readonly StoryFrameRequest[],
  ages: readonly number[],
  scenes: ReadonlyMap<string, GroupFrameScene>
): "SCENE_NOT_AVAILABLE" | "AGE_OUT_OF_PERIOD_RANGE" | "GROUP_AGE_NOT_POSSIBLE" | null {
  for (const frame of frames) {
    const scene = scenes.get(frame.sceneId);
    if (!scene || !scene.isActive || !sceneFitsFrame(scene, moment, frame.period)) return "SCENE_NOT_AVAILABLE";
    if (frame.period === "TODAY" && frame.targetAge !== ages[0]) return "AGE_OUT_OF_PERIOD_RANGE";
    if (!groupFrameFits(frame.period, ages, frame.targetAge, scene)) return "GROUP_AGE_NOT_POSSIBLE";
  }
  return null;
}

/** Ranges for Juče and Jednog dana, and the Danas scenes that fit everyone's own age. */
export async function groupOptions(ages: readonly number[]) {
  const youngest = Math.min(...ages);
  const oldest = Math.max(...ages);
  const today = await prisma.scene.findMany({
    where: { period: "TODAY", isActive: true, minAge: { lte: youngest }, maxAge: { gte: oldest } },
    select: { id: true }
  });
  const range = (period: LifePeriod) => groupAgeRange(period, ages);
  return { ranges: { YESTERDAY: range("YESTERDAY"), SOMEDAY: range("SOMEDAY") }, todaySceneIds: today.map((scene) => scene.id) };
}

/** The author and the participants of a story (accounts not deleted), author first. */
export async function storyMembers(storyId: string, db: Db = prisma): Promise<{ authorId: string; friendIds: string[] }> {
  const story = await db.story.findUniqueOrThrow({
    where: { id: storyId },
    select: {
      userId: true,
      participants: { where: { user: { deletedAt: null } }, select: { userId: true }, orderBy: { joinedAt: "asc" } }
    }
  });
  return { authorId: story.userId, friendIds: story.participants.map((participant) => participant.userId) };
}

/** Group stories authored this rolling 24 h (GROUP_STORIES_PER_DAY; deleted ones count). */
export async function countRecentGroupStories(userId: string, since: Date, db: Db = prisma): Promise<number> {
  return db.story.count({ where: { userId, group: true, createdAt: { gt: since } } });
}
