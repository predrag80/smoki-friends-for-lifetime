import { GENERATION_WINDOW_MS, lifePeriods, type LifePeriod } from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import type { FilmRow } from "./service.js";

type Db = Prisma.TransactionClient | typeof prisma;
type FilmRef = { id: string; userId: string };
type FilmWithVideo = { id: string; videoAssetId: string | null };

const latestFilmJob = {
  where: { type: "FILM" as const },
  orderBy: { createdAt: "desc" as const },
  take: 1,
  select: { status: true }
};

/** Queues a render of the film unless one is already waiting in the queue. */
export async function enqueueFilmRender(db: Db, film: FilmRef, options: { manual?: boolean } = {}): Promise<void> {
  const queued = await db.generationJob.findFirst({
    where: { filmId: film.id, type: "FILM", status: "QUEUED" },
    select: { id: true }
  });
  if (queued) return;
  await db.generationJob.create({
    data: {
      userId: film.userId,
      type: "FILM",
      filmId: film.id,
      manual: options.manual ?? false,
      maxAttempts: getEnv().GENERATION_MAX_ATTEMPTS
    }
  });
}

/** Removes a film's video now and leaves the film waiting for a new render. Returns storage keys to delete. */
async function dropVideo(db: Db, film: FilmWithVideo): Promise<string[]> {
  await db.film.update({ where: { id: film.id }, data: { videoAssetId: null, status: "PENDING" } });
  if (!film.videoAssetId) return [];
  const asset = await db.mediaAsset
    .delete({ where: { id: film.videoAssetId }, select: { storageKey: true } })
    .catch(() => null);
  return asset ? [asset.storageKey] : [];
}

/** Deletes films with their videos and queued renders. Returns storage keys to delete after the transaction. */
export async function deleteFilms(db: Db, films: FilmWithVideo[]): Promise<string[]> {
  if (films.length === 0) return [];
  const ids = films.map((film) => film.id);
  const assetIds = films.flatMap((film) => (film.videoAssetId ? [film.videoAssetId] : []));
  await db.generationJob.updateMany({
    where: { filmId: { in: ids }, status: "QUEUED" },
    data: { status: "CANCELED", finishedAt: new Date(), errorCode: "FILM_DELETED" }
  });
  const assets = await db.mediaAsset.findMany({ where: { id: { in: assetIds } }, select: { storageKey: true } });
  await db.film.deleteMany({ where: { id: { in: ids } } });
  await db.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  return assets.map((asset) => asset.storageKey);
}

/**
 * Removes frames from master films (a story was deleted, someone lost access to a shared photo). A film without
 * frames is deleted; the others lose their video now and are made again from the frames that are left.
 */
export async function removeMasterFrames(db: Db, where: Prisma.FilmFrameWhereInput): Promise<string[]> {
  const frames = await db.filmFrame.findMany({
    where: { AND: [where, { film: { kind: "MASTER" } }] },
    select: { id: true, filmId: true }
  });
  if (frames.length === 0) return [];
  await db.filmFrame.deleteMany({ where: { id: { in: frames.map((frame) => frame.id) } } });
  const films = await db.film.findMany({
    where: { id: { in: [...new Set(frames.map((frame) => frame.filmId))] } },
    select: { id: true, userId: true, videoAssetId: true, _count: { select: { frames: true } } }
  });
  const keys = await deleteFilms(
    db,
    films.filter((film) => film._count.frames === 0)
  );
  for (const film of films.filter((item) => item._count.frames > 0)) {
    keys.push(...(await dropVideo(db, film)));
    await enqueueFilmRender(db, film);
  }
  return keys;
}

/**
 * After a frame's photo job ends: the story film is made once no frame of the story is pending (again when a photo
 * changed), and master films with this frame are made again.
 */
export async function onMomentPhotoReady(momentId: string, options: { changed: boolean }): Promise<void> {
  const moment = await prisma.moment.findUnique({
    where: { id: momentId },
    select: { userId: true, storyId: true, story: { select: { deletedAt: true, film: { select: { id: true } } } } }
  });
  if (!moment || moment.story.deletedAt) return;

  const pending = await prisma.generationJob.count({
    where: { type: "PHOTO", status: { in: ["QUEUED", "IN_PROGRESS"] }, moment: { storyId: moment.storyId } }
  });
  if (pending === 0 && (options.changed || !moment.story.film)) {
    const film = await prisma.film.upsert({
      where: { storyId: moment.storyId },
      create: { userId: moment.userId, kind: "STORY", storyId: moment.storyId },
      update: {}
    });
    await enqueueFilmRender(prisma, film);
  }
  if (options.changed) {
    const masters = await prisma.film.findMany({
      where: { kind: "MASTER", frames: { some: { momentId } } },
      select: { id: true, userId: true }
    });
    for (const film of masters) await enqueueFilmRender(prisma, film);
  }
}

/** After a shared photo is made: the group film and master films with this photo. */
export async function onSharedPhotoReady(sharedMomentId: string): Promise<void> {
  const moment = await prisma.sharedMoment.findUnique({ where: { id: sharedMomentId }, select: { ownerId: true } });
  if (!moment) return;
  const film = await prisma.film.upsert({
    where: { sharedMomentId },
    create: { userId: moment.ownerId, kind: "SHARED", sharedMomentId },
    update: {}
  });
  await enqueueFilmRender(prisma, film);
  const masters = await prisma.film.findMany({
    where: { kind: "MASTER", frames: { some: { sharedMomentId } } },
    select: { id: true, userId: true }
  });
  for (const master of masters) await enqueueFilmRender(prisma, master);
}

/**
 * A shared photo was removed because someone left (or deleted the account). Every film that shows it loses its
 * video now (it shows that person); the person's own master films lose the frame. Master films of the others are
 * made again at once without the photo, and again with the new photo once it is ready (onSharedPhotoReady).
 */
export async function onSharedPhotoRemoved(db: Db, sharedMomentId: string, leftUserId: string): Promise<string[]> {
  const keys = await removeMasterFrames(db, { sharedMomentId, film: { userId: leftUserId } });
  const films = await db.film.findMany({
    where: { OR: [{ sharedMomentId }, { kind: "MASTER", frames: { some: { sharedMomentId } } }] },
    select: { id: true, userId: true, kind: true, videoAssetId: true }
  });
  for (const film of films) {
    keys.push(...(await dropVideo(db, film)));
    if (film.kind === "MASTER") await enqueueFilmRender(db, film);
  }
  return keys;
}

/** Before a shared moment is deleted: its group film goes, and every master film loses the photo. */
export async function onSharedMomentDeleted(db: Db, sharedMomentId: string): Promise<string[]> {
  const keys = await removeMasterFrames(db, { sharedMomentId });
  const group = await db.film.findMany({ where: { sharedMomentId }, select: { id: true, videoAssetId: true } });
  keys.push(...(await deleteFilms(db, group)));
  return keys;
}

/** Before a story's frames are deleted: its film goes, and master films lose those frames. */
export async function onStoryDeleted(db: Db, storyId: string, momentIds: string[]): Promise<string[]> {
  const keys = await removeMasterFrames(db, { momentId: { in: momentIds } });
  const story = await db.film.findMany({ where: { storyId }, select: { id: true, videoAssetId: true } });
  keys.push(...(await deleteFilms(db, story)));
  return keys;
}

/** Master films the user started in the rolling 24-hour window (the MASTER_FILMS_PER_DAY limit). */
export async function countRecentMasterFilms(userId: string, now = new Date()): Promise<number> {
  return prisma.generationJob.count({
    where: { userId, type: "FILM", manual: true, createdAt: { gt: new Date(now.getTime() - GENERATION_WINDOW_MS) } }
  });
}

/** Frames a master film may use: the user's own frames with a photo and shared photos the user is on. */
export async function loadAvailableFrames(
  userId: string,
  request: { momentIds: string[]; sharedMomentIds: string[] }
): Promise<{ moments: Set<string>; sharedMoments: Set<string> }> {
  const [moments, shared] = await Promise.all([
    prisma.moment.findMany({
      where: { id: { in: request.momentIds }, userId, photoAssetId: { not: null }, story: { deletedAt: null } },
      select: { id: true }
    }),
    prisma.sharedMoment.findMany({
      where: {
        id: { in: request.sharedMomentIds },
        photoAssetId: { not: null },
        OR: [{ ownerId: userId }, { participants: { some: { userId } } }]
      },
      select: { id: true }
    })
  ]);
  return { moments: new Set(moments.map((item) => item.id)), sharedMoments: new Set(shared.map((item) => item.id)) };
}

/** Include for a film's DTO: the latest render. */
export const filmInclude = { jobs: latestFilmJob } satisfies Prisma.FilmInclude;

type FilmWithJobs = Prisma.FilmGetPayload<{ include: typeof filmInclude }>;

export function filmRow(film: FilmWithJobs, frames: { count: number; posterAssetId: string | null }): FilmRow {
  return {
    id: film.id,
    kind: film.kind,
    status: film.status,
    videoAssetId: film.videoAssetId,
    durationMs: film.durationMs,
    createdAt: film.createdAt,
    latestJob: film.jobs[0] ?? null,
    frameCount: frames.count,
    posterAssetId: frames.posterAssetId
  };
}

/** Photos of a story's frames in period order (Juče, Danas, Jednog dana). */
export function storyPhotos(moments: { period: LifePeriod; photoAssetId: string | null }[]): string[] {
  return [...moments]
    .sort((a, b) => lifePeriods.indexOf(a.period) - lifePeriods.indexOf(b.period))
    .flatMap((moment) => (moment.photoAssetId ? [moment.photoAssetId] : []));
}

/** The user's master films, newest first, as DTO rows. */
export async function loadMasterFilms(userId: string): Promise<FilmRow[]> {
  const films = await prisma.film.findMany({
    where: { userId, kind: "MASTER" },
    orderBy: { createdAt: "desc" },
    include: {
      ...filmInclude,
      frames: {
        orderBy: { position: "asc" },
        select: { moment: { select: { photoAssetId: true } }, sharedMoment: { select: { photoAssetId: true } } }
      }
    }
  });
  return films.map((film) => {
    const photos = film.frames.flatMap((frame) => {
      const id = frame.moment?.photoAssetId ?? frame.sharedMoment?.photoAssetId;
      return id ? [id] : [];
    });
    return filmRow(film, { count: film.frames.length, posterAssetId: photos[0] ?? null });
  });
}
