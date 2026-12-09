import type { Prisma } from "@prisma/client";

import { getEnv } from "../../config/env.js";
import { lockKey } from "../../lib/locks.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { deleteObjects } from "../../lib/storage.js";
import { onGroupFramesRemoved, onStoryDeleted } from "../films/data.js";

type Logger = { error: (obj: object, msg?: string) => void };
type Tx = Prisma.TransactionClient;

/**
 * Someone is no longer on a film with friends (left, was removed by the author, ended the friendship, deleted the
 * account, or a parent link ended). Their face must disappear at once: every frame's photo goes now, with the videos
 * of the films that show it, and the frames are made again with the people who stay. Without friends left the film is
 * deleted (it would be the author's solo film made from group photos).
 */
export async function removeFromGroupStory(storyId: string, userId: string, logger: Logger): Promise<"REMOVED" | "NOT_FOUND"> {
  const keys = await prisma.$transaction(async (tx) => {
    await lockKey(tx, `story:${storyId}`);
    const removed = await tx.storyParticipant.deleteMany({ where: { storyId, userId } });
    if (removed.count === 0) return null;
    const story = await tx.story.findUniqueOrThrow({
      where: { id: storyId },
      select: {
        userId: true,
        deletedAt: true,
        moments: { select: { id: true, photoAssetId: true, sourcePhotoId: true } },
        participants: { where: { user: { deletedAt: null } }, select: { userId: true } }
      }
    });
    if (story.deletedAt) return [];
    const momentIds = story.moments.map((moment) => moment.id);
    await tx.generationJob.updateMany({
      where: { momentId: { in: momentIds }, status: "QUEUED" },
      data: { status: "CANCELED", finishedAt: new Date(), errorCode: "PARTICIPANTS_CHANGED" }
    });
    if (story.participants.length === 0) return deleteGroupStory(tx, storyId, story.moments);

    const filmKeys = await onGroupFramesRemoved(tx, storyId, momentIds, userId);
    const photoIds = story.moments.flatMap((moment) => (moment.photoAssetId ? [moment.photoAssetId] : []));
    const photos = await tx.mediaAsset.findMany({ where: { id: { in: photoIds } }, select: { storageKey: true } });
    for (const moment of story.moments) {
      await tx.moment.update({
        where: { id: moment.id },
        data: {
          photoAssetId: null,
          status: "PHOTO_PENDING",
          jobs: {
            create: {
              userId: story.userId,
              type: "PHOTO",
              inputAssetId: moment.sourcePhotoId,
              maxAttempts: getEnv().GENERATION_MAX_ATTEMPTS
            }
          }
        }
      });
    }
    await tx.mediaAsset.deleteMany({ where: { id: { in: photoIds } } });
    return [...photos.map((photo) => photo.storageKey), ...filmKeys];
  });
  if (keys === null) return "NOT_FOUND";
  await deleteObjects(keys).catch((error: unknown) => logger.error({ err: error }, "Group frame files not deleted"));
  void recordStat("story.participant_left");
  return "REMOVED";
}

/** A film with friends without friends left: its film, frames and photos go (the story row stays, marked deleted). */
async function deleteGroupStory(
  tx: Tx,
  storyId: string,
  moments: { id: string; photoAssetId: string | null }[]
): Promise<string[]> {
  const momentIds = moments.map((moment) => moment.id);
  const photoIds = moments.flatMap((moment) => (moment.photoAssetId ? [moment.photoAssetId] : []));
  const filmKeys = await onStoryDeleted(tx, storyId, momentIds);
  const photos = await tx.mediaAsset.findMany({ where: { id: { in: photoIds } }, select: { storageKey: true } });
  await tx.moment.deleteMany({ where: { storyId } });
  await tx.mediaAsset.deleteMany({ where: { id: { in: photoIds } } });
  await tx.story.update({ where: { id: storyId }, data: { deletedAt: new Date() } });
  return [...photos.map((photo) => photo.storageKey), ...filmKeys];
}

/** The user leaves every film with friends made by others (account deleted, or closed by the guardian). */
export async function leaveAllGroupStories(userId: string, logger: Logger): Promise<number> {
  const memberships = await prisma.storyParticipant.findMany({ where: { userId }, select: { storyId: true } });
  for (const { storyId } of memberships) await removeFromGroupStory(storyId, userId, logger);
  return memberships.length;
}

/**
 * Two people are no longer allowed together (a friendship ended, a parent link ended): on films one of them made, the
 * other leaves. `onBothFriends` decides for films a third person made with both of them (null: they stay).
 */
export async function separateOnGroupStories(
  a: string,
  b: string,
  logger: Logger,
  onBothFriends: string | null = null
): Promise<void> {
  const together = await prisma.story.findMany({
    where: {
      group: true,
      deletedAt: null,
      AND: [
        { OR: [{ userId: a }, { participants: { some: { userId: a } } }] },
        { OR: [{ userId: b }, { participants: { some: { userId: b } } }] }
      ]
    },
    select: { id: true, userId: true }
  });
  for (const story of together) {
    const leaving = story.userId === a ? b : story.userId === b ? a : onBothFriends;
    if (leaving) await removeFromGroupStory(story.id, leaving, logger);
  }
}
