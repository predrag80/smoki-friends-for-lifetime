import { canSharePublicly, GENERATION_WINDOW_MS } from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { prisma } from "../../lib/prisma.js";
import { deleteObjects } from "../../lib/storage.js";
import { filmInclude, filmRow, onStoryDeleted, storyPhotos } from "../films/data.js";
import { FREE_FAILURE_CODES } from "../generation/job-runs.js";
import { displayName } from "../shared/service.js";
import type { StoryRow } from "./service.js";

type Logger = { error: (obj: object, msg?: string) => void };
type Db = Prisma.TransactionClient | typeof prisma;

/** Solo stories the user started in the rolling 24-hour window, deleted ones included (the STORIES_PER_DAY limit). */
export async function countRecentStories(userId: string, now = new Date(), db: Db = prisma): Promise<number> {
  return db.story.count({
    where: { userId, group: false, createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) } }
  });
}

/** Photo jobs per moment in the rolling 24-hour window, for all of the user's moments in one query. */
async function countRecentPhotoJobsByMoment(userId: string, now = new Date()): Promise<Map<string, number>> {
  const groups = await prisma.generationJob.groupBy({
    by: ["momentId"],
    where: {
      userId,
      type: "PHOTO",
      momentId: { not: null },
      createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) },
      // Same rule as the limit itself (countRecentPhotoJobs): provider outages do not use the user's tries.
      NOT: { status: "FAILED", errorCode: { in: FREE_FAILURE_CODES } }
    },
    _count: { _all: true }
  });
  return new Map(groups.map((group) => [group.momentId ?? "", group._count._all]));
}

const personSelect = { id: true, username: true, email: true, deletedAt: true } as const;

/**
 * The user's stories and the films with friends the user is on (not deleted), newest first, with what the story DTO
 * needs (`ownerAge`: public links).
 */
export async function loadStories(userId: string, ownerAge: number): Promise<StoryRow[]> {
  const [stories, recentJobs] = await Promise.all([
    prisma.story.findMany({
      // A film with friends whose author deleted the account is gone for the friends at once (purged soon after).
      where: { deletedAt: null, user: { deletedAt: null }, OR: [{ userId }, { participants: { some: { userId } } }] },
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: personSelect },
        participants: { orderBy: { joinedAt: "asc" }, select: { user: { select: personSelect } } },
        moments: {
          include: {
            scene: { include: { translations: true } },
            jobs: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, errorCode: true } }
          }
        },
        film: { include: filmInclude }
      }
    }),
    countRecentPhotoJobsByMoment(userId)
  ]);

  return stories.map((story) => {
    const photos = storyPhotos(story.moments);
    const isAuthor = story.userId === userId;
    const people: StoryRow["people"] = story.group
      ? [
          { userId: null, name: displayName(story.user), role: "AUTHOR", isMe: isAuthor },
          ...story.participants
            .filter((participant) => !participant.user.deletedAt)
            .map((participant) => ({
              // Only the author removes friends from the film.
              userId: isAuthor ? participant.user.id : null,
              name: displayName(participant.user),
              role: "FRIEND" as const,
              isMe: participant.user.id === userId
            }))
        ]
      : [];
    return {
      id: story.id,
      moment: story.moment,
      createdAt: story.createdAt,
      group: story.group,
      isAuthor,
      people,
      moments: story.moments.map((moment) => ({
        ...moment,
        latestJob: moment.jobs[0] ?? null,
        recentJobs: recentJobs.get(moment.id) ?? 0
      })),
      film: story.film
        ? filmRow(story.film, {
            count: photos.length,
            posterAssetId: photos[0] ?? null,
            canShareLink: isAuthor && canSharePublicly({ kind: "STORY", hasSharedFrames: story.group, ownerAge }),
            viewerIsOwner: isAuthor
          })
        : null
    };
  });
}

class StoryBusyError extends Error {}

/**
 * Deletes a story's frames and their files. The story row stays (marked deleted) so it still counts towards the
 * daily story limit. Queued photo jobs are canceled; a photo that is being made right now blocks the deletion.
 */
export async function deleteStory(
  userId: string,
  storyId: string,
  logger: Logger
): Promise<"DELETED" | "NOT_FOUND" | "GENERATION_IN_PROGRESS"> {
  const story = await prisma.story.findFirst({
    where: { id: storyId, userId, deletedAt: null },
    select: { id: true, moments: { select: { id: true, photoAssetId: true, videoAssetId: true } } }
  });
  if (!story) return "NOT_FOUND";

  const momentIds = story.moments.map((moment) => moment.id);
  const assetIds = story.moments.flatMap((moment) =>
    [moment.photoAssetId, moment.videoAssetId].filter((id): id is string => id !== null)
  );

  let storageKeys: string[];
  try {
    storageKeys = await prisma.$transaction(async (tx) => {
      // Cancel first: the worker only claims QUEUED jobs, so none of these can start after this point.
      await tx.generationJob.updateMany({
        where: { momentId: { in: momentIds }, status: "QUEUED" },
        data: { status: "CANCELED", finishedAt: new Date(), errorCode: "STORY_DELETED" }
      });
      const running = await tx.generationJob.count({ where: { momentId: { in: momentIds }, status: "IN_PROGRESS" } });
      if (running > 0) throw new StoryBusyError();

      // The story film goes, and master films lose these frames.
      const filmKeys = await onStoryDeleted(tx, story.id, momentIds);
      const assets = await tx.mediaAsset.findMany({ where: { id: { in: assetIds } }, select: { storageKey: true } });
      await tx.moment.deleteMany({ where: { storyId: story.id } });
      await tx.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
      await tx.story.update({ where: { id: story.id }, data: { deletedAt: new Date() } });
      return [...assets.map((asset) => asset.storageKey), ...filmKeys];
    });
  } catch (error) {
    if (error instanceof StoryBusyError) return "GENERATION_IN_PROGRESS";
    throw error;
  }

  // The rows are gone; a file left behind by a storage error is only an orphan in the private bucket.
  await deleteObjects(storageKeys).catch((error: unknown) => logger.error({ err: error }, "Story files not deleted"));
  return "DELETED";
}

/**
 * What GET /story/status answers (one query): the user's own jobs, and those of the shared photos and group films the
 * user is on. Polled every few seconds while something is made, so it must stay cheap.
 */
export async function loadStoryStatus(userId: string): Promise<{ pending: number; version: string }> {
  const rows = await prisma.$queryRaw<{ pending: bigint; total: bigint; latest: Date | null }[]>`
    WITH "moments" AS (
      SELECT "id" FROM "SharedMoment" WHERE "ownerId" = ${userId}
      UNION SELECT "sharedMomentId" FROM "SharedParticipant" WHERE "userId" = ${userId}
    ), "groups" AS (
      SELECT "storyId" AS "id" FROM "StoryParticipant" WHERE "userId" = ${userId}
    )
    SELECT COUNT(*) FILTER (WHERE j."status"::text IN ('QUEUED', 'IN_PROGRESS')) AS "pending",
           COUNT(*) AS "total",
           MAX(GREATEST(j."createdAt", COALESCE(j."startedAt", j."createdAt"), COALESCE(j."finishedAt", j."createdAt")))
             AS "latest"
    FROM "GenerationJob" j
    WHERE j."userId" = ${userId}
       OR j."sharedMomentId" IN (SELECT "id" FROM "moments")
       OR j."filmId" IN (SELECT "id" FROM "Film" WHERE "sharedMomentId" IN (SELECT "id" FROM "moments"))
       OR j."momentId" IN (SELECT "id" FROM "Moment" WHERE "storyId" IN (SELECT "id" FROM "groups"))
       OR j."filmId" IN (SELECT "id" FROM "Film" WHERE "storyId" IN (SELECT "id" FROM "groups"))`;
  const row = rows[0];
  const pending = Number(row?.pending ?? 0);
  return { pending, version: `${pending}:${Number(row?.total ?? 0)}:${row?.latest?.getTime() ?? 0}` };
}
