import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { resolve } from "node:path";

import { defaultLocale, FILM_FORMAT, lifePeriods, type AppLocale } from "@sffl/shared";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { deleteObjects, getObject, mediaKey, putObject } from "../../lib/storage.js";
import { nextRetryDelay } from "../generation/retry.js";
import { displayName } from "../shared/service.js";
import { creditsLine, filmCopy, sharedFrameText, soloFrameText, type FrameText } from "./copy.js";
import { renderFilm } from "./render.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

type FilmFrameSource = FrameText & { storageKey: string };
type FilmContent = { frames: FilmFrameSource[]; credits: string[] | null };

type Translations = { locale: AppLocale; title: string }[];

function title(translations: Translations, sceneId: string, locale: AppLocale): string {
  return (
    translations.find((item) => item.locale === locale)?.title ??
    translations.find((item) => item.locale === defaultLocale)?.title ??
    sceneId
  );
}

const sceneSelect = { id: true, translations: { select: { locale: true, title: true } } } as const;
const person = { select: { username: true, email: true, deletedAt: true } } as const;

/** The frames of a film with their captions, in order. Frames without a photo (yet) are left out. */
async function loadFilmContent(film: { id: string; userId: string; kind: string }, locale: AppLocale): Promise<FilmContent> {
  const copy = filmCopy(locale);

  if (film.kind === "STORY") {
    const story = await prisma.film.findUniqueOrThrow({ where: { id: film.id } }).story({
      select: {
        deletedAt: true,
        moments: {
          where: { photoAssetId: { not: null } },
          select: { period: true, targetAge: true, scene: { select: sceneSelect }, photoAsset: { select: { storageKey: true } } }
        }
      }
    });
    if (!story || story.deletedAt) return { frames: [], credits: null };
    const frames = [...story.moments]
      .sort((a, b) => lifePeriods.indexOf(a.period) - lifePeriods.indexOf(b.period))
      .flatMap((moment) =>
        moment.photoAsset
          ? [
              {
                storageKey: moment.photoAsset.storageKey,
                ...soloFrameText(copy, { period: moment.period, sceneTitle: title(moment.scene.translations, moment.scene.id, locale), age: moment.targetAge })
              }
            ]
          : []
      );
    return { frames, credits: null };
  }

  if (film.kind === "SHARED") {
    const moment = await prisma.film.findUniqueOrThrow({ where: { id: film.id } }).sharedMoment({
      select: {
        targetAge: true,
        scene: { select: sceneSelect },
        photoAsset: { select: { storageKey: true } },
        owner: person,
        participants: { orderBy: { joinedAt: "asc" }, select: { user: person } }
      }
    });
    if (!moment?.photoAsset) return { frames: [], credits: null };
    const people = [moment.owner, ...moment.participants.map((participant) => participant.user)].filter((user) => !user.deletedAt);
    return {
      frames: [
        {
          storageKey: moment.photoAsset.storageKey,
          ...sharedFrameText(copy, { sceneTitle: title(moment.scene.translations, moment.scene.id, locale), targetAge: moment.targetAge })
        }
      ],
      credits: people.map(displayName)
    };
  }

  // MASTER: the frames the user picked, in order; only own frames and shared photos the user is (still) on.
  const frames = await prisma.filmFrame.findMany({
    where: { filmId: film.id },
    orderBy: { position: "asc" },
    select: {
      moment: {
        select: {
          userId: true,
          period: true,
          targetAge: true,
          story: { select: { deletedAt: true } },
          scene: { select: sceneSelect },
          photoAsset: { select: { storageKey: true } }
        }
      },
      sharedMoment: {
        select: {
          ownerId: true,
          targetAge: true,
          participants: { select: { userId: true } },
          scene: { select: sceneSelect },
          photoAsset: { select: { storageKey: true } }
        }
      }
    }
  });
  return {
    frames: frames.flatMap((frame): FilmFrameSource[] => {
      const { moment, sharedMoment } = frame;
      if (moment?.photoAsset && moment.userId === film.userId && !moment.story.deletedAt) {
        return [
          {
            storageKey: moment.photoAsset.storageKey,
            ...soloFrameText(copy, { period: moment.period, sceneTitle: title(moment.scene.translations, moment.scene.id, locale), age: moment.targetAge })
          }
        ];
      }
      const member = sharedMoment && (sharedMoment.ownerId === film.userId || sharedMoment.participants.some((p) => p.userId === film.userId));
      if (sharedMoment?.photoAsset && member) {
        return [
          {
            storageKey: sharedMoment.photoAsset.storageKey,
            ...sharedFrameText(copy, { sceneTitle: title(sharedMoment.scene.translations, sharedMoment.scene.id, locale), targetAge: sharedMoment.targetAge })
          }
        ];
      }
      return [];
    }),
    credits: null
  };
}

async function musicFile(path: string | undefined): Promise<string | undefined> {
  if (!path) return undefined;
  const full = resolve(path);
  return access(full).then(
    () => full,
    () => undefined
  );
}

async function finish(jobId: string, status: "CANCELED" | "FAILED", errorCode: string, errorMessage?: string) {
  await prisma.generationJob.update({
    where: { id: jobId },
    data: { status, finishedAt: new Date(), lockedBy: null, errorCode, errorMessage: errorMessage?.slice(0, 500) ?? null }
  });
}

/** Renders a film (story, group or master) and replaces its previous video. */
export async function processFilmJob(jobId: string, logger: Logger): Promise<void> {
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    select: { id: true, filmId: true, attempts: true, maxAttempts: true, createdAt: true }
  });
  const film = job.filmId
    ? await prisma.film.findUnique({
        where: { id: job.filmId },
        select: { id: true, userId: true, kind: true, user: { select: { locale: true, deletedAt: true } } }
      })
    : null;
  if (!film || film.user.deletedAt) return finish(job.id, "CANCELED", "INVALID_JOB");

  try {
    const env = getEnv();
    const content = await loadFilmContent(film, film.user.locale);
    // Nothing to show yet (e.g. the shared photo is being made again); the next photo starts a new render.
    if (content.frames.length === 0) return finish(job.id, "CANCELED", "NO_FRAMES");

    const copy = filmCopy(film.user.locale);
    const images = await Promise.all(content.frames.map((frame) => getObject(frame.storageKey)));
    const result = await renderFilm({
      frames: content.frames.map((frame, index) => ({ image: images[index]!, kicker: frame.kicker, caption: frame.caption })),
      closing: {
        claim: copy.claim,
        tagline: copy.tagline,
        ...(content.credits ? { credits: creditsLine(copy, content.credits) } : {})
      },
      ffmpegPath: env.FFMPEG_PATH,
      musicFile: await musicFile(env.FILM_MUSIC_FILE)
    });

    // A photo changed again while this render ran: the newer render wins.
    const newer = await prisma.generationJob.count({
      where: { filmId: film.id, type: "FILM", createdAt: { gt: job.createdAt }, status: { in: ["QUEUED", "IN_PROGRESS", "SUCCEEDED"] } }
    });
    if (newer > 0) return finish(job.id, "CANCELED", "SUPERSEDED");

    const storageKey = mediaKey(film.userId, "film", randomUUID(), "mp4");
    await putObject(storageKey, result.video, "video/mp4");
    const previous = await prisma.$transaction(async (tx) => {
      const current = await tx.film.findUnique({ where: { id: film.id }, select: { videoAssetId: true } });
      if (!current) return null;
      const asset = await tx.mediaAsset.create({
        data: {
          userId: film.userId,
          kind: "FINAL_FILM",
          storageKey,
          contentType: "video/mp4",
          byteSize: result.video.length,
          width: FILM_FORMAT.width,
          height: FILM_FORMAT.height,
          durationMs: result.durationMs
        }
      });
      await tx.film.update({
        where: { id: film.id },
        data: { videoAssetId: asset.id, status: "READY", durationMs: result.durationMs }
      });
      await tx.generationJob.update({
        where: { id: job.id },
        data: { status: "SUCCEEDED", outputAssetId: asset.id, provider: "ffmpeg", finishedAt: new Date(), lockedBy: null, errorCode: null, errorMessage: null }
      });
      return { videoAssetId: current.videoAssetId };
    });

    if (!previous) {
      // The film was deleted while it was being made.
      await deleteObjects([storageKey]).catch(() => undefined);
      return finish(job.id, "CANCELED", "FILM_DELETED");
    }
    if (previous.videoAssetId) {
      const old = await prisma.mediaAsset.delete({ where: { id: previous.videoAssetId } }).catch(() => null);
      if (old) await deleteObjects([old.storageKey]).catch(() => undefined);
    }
    logger.info({ jobId: job.id, filmId: film.id, kind: film.kind, frames: content.frames.length, ms: result.durationMs }, "Film rendered");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ jobId: job.id, filmId: film.id, attempt: job.attempts, err: error }, "Film rendering failed");
    if (job.attempts < job.maxAttempts) {
      await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          status: "QUEUED",
          runAfter: new Date(Date.now() + nextRetryDelay(error, job.attempts)),
          lockedBy: null,
          lockedAt: null,
          errorCode: "RENDER_FAILED",
          errorMessage: message.slice(0, 500)
        }
      });
      return;
    }
    await finish(job.id, "FAILED", "RENDER_FAILED", message);
    // The previous video stays when there is one; otherwise the app keeps showing the preview and offers a retry.
    await prisma.film.updateMany({ where: { id: film.id, videoAssetId: null }, data: { status: "FAILED" } });
  }
}
