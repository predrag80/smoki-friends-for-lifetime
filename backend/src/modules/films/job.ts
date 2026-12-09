import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { resolve } from "node:path";

import { defaultLocale, FILM_FORMAT, FILM_FORMAT_VERTICAL, lifePeriods, type AppLocale } from "@sffl/shared";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { deleteObjects, getObject, mediaKey, putObject } from "../../lib/storage.js";
import { isOutOfAttempts, saveOrRemove, workerLostError } from "../generation/job-runs.js";
import { nextRetryDelay } from "../generation/retry.js";
import { displayName } from "../shared/service.js";
import { creditsLine, filmCopy, frameAge, sharedFrameText, soloFrameText, type FrameText } from "./copy.js";
import { notifyFilmReady } from "../reminders/data.js";
import { dropVertical, enqueueFilmRender } from "./data.js";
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
        group: true,
        user: person,
        participants: { orderBy: { joinedAt: "asc" }, select: { user: person } },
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
                ...soloFrameText(copy, {
                  period: moment.period,
                  sceneTitle: title(moment.scene.translations, moment.scene.id, locale),
                  age: frameAge(story.group, moment.period, moment.targetAge)
                })
              }
            ]
          : []
      );
    // A film with friends ends with everyone's names, like the group film.
    const people = [story.user, ...story.participants.map((participant) => participant.user)].filter((user) => !user.deletedAt);
    return { frames, credits: story.group ? people.map(displayName) : null };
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
          story: { select: { deletedAt: true, group: true, participants: { select: { userId: true } } } },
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
      // Own frames, and frames of films with friends the user is (still) on.
      const onStory = moment && (moment.userId === film.userId || moment.story.participants.some((p) => p.userId === film.userId));
      if (moment?.photoAsset && onStory && !moment.story.deletedAt) {
        return [
          {
            storageKey: moment.photoAsset.storageKey,
            ...soloFrameText(copy, {
              period: moment.period,
              sceneTitle: title(moment.scene.translations, moment.scene.id, locale),
              age: frameAge(moment.story.group, moment.period, moment.targetAge)
            })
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

/**
 * Renders a film (story, group or master) and replaces its previous video; FILM_VERTICAL jobs make the 9:16 version
 * for social stories. A new 16:9 version makes the old 9:16 one outdated: it is removed and made again.
 */
export async function processFilmJob(jobId: string, logger: Logger): Promise<void> {
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    select: { id: true, type: true, filmId: true, attempts: true, maxAttempts: true, createdAt: true }
  });
  const vertical = job.type === "FILM_VERTICAL";
  const film = job.filmId
    ? await prisma.film.findUnique({
        where: { id: job.filmId },
        select: {
          id: true,
          userId: true,
          kind: true,
          videoAssetId: true,
          user: { select: { locale: true, deletedAt: true } }
        }
      })
    : null;
  if (!film || film.user.deletedAt) return finish(job.id, "CANCELED", "INVALID_JOB");
  // The 9:16 version follows the current film; without one there is nothing to make it from.
  if (vertical && !film.videoAssetId) return finish(job.id, "CANCELED", "FILM_NOT_READY");

  try {
    if (isOutOfAttempts(job)) throw workerLostError();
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
      musicFile: await musicFile(env.FILM_MUSIC_FILE),
      orientation: vertical ? "portrait" : "landscape"
    });

    // A photo changed again while this render ran: the newer render wins.
    const newer = await prisma.generationJob.count({
      where: { filmId: film.id, type: job.type, createdAt: { gt: job.createdAt }, status: { in: ["QUEUED", "IN_PROGRESS", "SUCCEEDED"] } }
    });
    if (newer > 0) return finish(job.id, "CANCELED", "SUPERSEDED");

    const format = vertical ? FILM_FORMAT_VERTICAL : FILM_FORMAT;
    const storageKey = mediaKey(film.userId, "film", randomUUID(), "mp4");
    await putObject(storageKey, result.video, "video/mp4");
    const outcome = await saveOrRemove(storageKey, () => prisma.$transaction(async (tx) => {
      const current = await tx.film.findUnique({
        where: { id: film.id },
        select: { id: true, userId: true, videoAssetId: true, verticalAssetId: true }
      });
      // Deleted meanwhile, or (for the 9:16 version) the film changed again and lost its video.
      if (!current || (vertical && !current.videoAssetId)) return null;
      const asset = await tx.mediaAsset.create({
        data: {
          userId: film.userId,
          kind: "FINAL_FILM",
          storageKey,
          contentType: "video/mp4",
          byteSize: result.video.length,
          width: format.width,
          height: format.height,
          durationMs: result.durationMs
        }
      });
      let staleKeys: string[] = [];
      if (vertical) {
        await tx.film.update({ where: { id: film.id }, data: { verticalAssetId: asset.id } });
      } else {
        await tx.film.update({
          where: { id: film.id },
          data: { videoAssetId: asset.id, status: "READY", durationMs: result.durationMs, readyAt: new Date() }
        });
        // The 9:16 version shows the previous film: remove it and make it again for this one.
        if (current.verticalAssetId) {
          staleKeys = await dropVertical(tx, current);
          await enqueueFilmRender(tx, current, { vertical: true });
        }
      }
      await tx.generationJob.update({
        where: { id: job.id },
        data: { status: "SUCCEEDED", outputAssetId: asset.id, provider: "ffmpeg", finishedAt: new Date(), lockedBy: null, errorCode: null, errorMessage: null }
      });
      return { previousAssetId: vertical ? current.verticalAssetId : current.videoAssetId, staleKeys };
    }));

    if (!outcome) {
      await deleteObjects([storageKey]).catch(() => undefined);
      return finish(job.id, "CANCELED", "FILM_CHANGED");
    }
    const oldKeys = [...outcome.staleKeys];
    if (outcome.previousAssetId) {
      const old = await prisma.mediaAsset.delete({ where: { id: outcome.previousAssetId } }).catch(() => null);
      if (old) oldKeys.push(old.storageKey);
    }
    await deleteObjects(oldKeys).catch(() => undefined);
    logger.info(
      { jobId: job.id, filmId: film.id, kind: film.kind, vertical, frames: content.frames.length, ms: result.durationMs },
      "Film rendered"
    );
    void recordStat(vertical ? "film.vertical" : "film.rendered", { dimension: film.kind });
    // "Tvoj film je spreman" after the first version of a story film.
    if (!vertical) {
      await notifyFilmReady(film.id, logger).catch((error: unknown) => logger.error({ err: error, filmId: film.id }, "Film email not sent"));
    }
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
    void recordStat("film.failed", { dimension: vertical ? "VERTICAL" : film.kind });
    // The previous video stays when there is one; otherwise the app keeps showing the preview and offers a retry.
    // A failed 9:16 version leaves the film as it is (it can be requested again).
    if (!vertical) await prisma.film.updateMany({ where: { id: film.id, videoAssetId: null }, data: { status: "FAILED" } });
  }
}
