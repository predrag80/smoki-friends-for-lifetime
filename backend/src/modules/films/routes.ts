import { canSharePublicly, createMasterFilmRequestSchema, getAge, type PublicFilm, type ShareLinkResponse } from "@sffl/shared";
import type { FastifyInstance, FastifyReply } from "fastify";

import { getEnv } from "../../config/env.js";
import { generateToken } from "../../lib/crypto.js";
import { lockKey } from "../../lib/locks.js";
import { prisma } from "../../lib/prisma.js";
import { sendStoredFile } from "../../lib/send-media.js";
import { deleteObjects } from "../../lib/storage.js";
import { recordRejection, recordStat } from "../../lib/stats.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { countRecentMasterFilms, deleteFilms, enqueueFilmRender, filmVideos, loadAvailableFrames } from "./data.js";
import { checkMasterFrames, shareUrl } from "./service.js";

function fail(reply: FastifyReply, status: number, error: string) {
  reply.log.info({ status, code: error }, "Film request rejected");
  recordRejection(error);
  return reply.code(status).send({ error });
}

/** A film the user may watch: their own, or a group film of a shared photo they are on. */
function visibleFilm(userId: string) {
  return {
    OR: [
      { userId },
      { kind: "SHARED" as const, sharedMoment: { participants: { some: { userId } } } },
      { kind: "STORY" as const, story: { deletedAt: null, participants: { some: { userId } } } }
    ]
  };
}

/** Active public link with a ready film of an account that still exists. */
async function findSharedFilm(token: string) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const link = await prisma.shareLink.findUnique({
    where: { token },
    select: {
      id: true,
      revokedAt: true,
      user: { select: { deletedAt: true } },
      film: {
        select: {
          kind: true,
          durationMs: true,
          videoAsset: { select: { storageKey: true, contentType: true, byteSize: true } }
        }
      }
    }
  });
  if (!link || link.revokedAt || link.user.deletedAt || !link.film?.videoAsset) return null;
  return { id: link.id, film: link.film, video: link.film.videoAsset };
}

/** Public: the page /s/<token> and its video, without signing in (phase 7). */
export async function publicShareRoutes(app: FastifyInstance) {
  app.get<{ Params: { token: string } }>("/share/:token", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request, reply) => {
    const shared = await findSharedFilm(request.params.token);
    if (!shared) return fail(reply, 404, "SHARE_NOT_FOUND");
    const body: PublicFilm = {
      kind: shared.film.kind,
      durationMs: shared.film.durationMs,
      videoUrl: `${getEnv().API_URL.replace(/\/$/, "")}/share/${request.params.token}/video`
    };
    return reply.header("cache-control", "no-store").header("x-robots-tag", "noindex").send(body);
  });

  app.get<{ Params: { token: string } }>(
    "/share/:token/video",
    { config: { rateLimit: { max: 240, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const shared = await findSharedFilm(request.params.token);
      if (!shared) return fail(reply, 404, "SHARE_NOT_FOUND");
      reply.header("x-robots-tag", "noindex");
      // Short private caching: the film can change (a frame made again) or the link can be turned off.
      const sent = await sendStoredFile(request, reply, shared.video, "private, max-age=300");
      if (sent.countsAsView) {
        await prisma.shareLink.update({ where: { id: shared.id }, data: { viewCount: { increment: 1 } } }).catch(() => undefined);
        void recordStat("share_link.view");
      }
      return reply;
    }
  );
}

/** Making a film costs server time (ffmpeg); a person never needs more than a few of these a minute. */
const renderLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

export async function filmRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** The 9:16 version for social stories, made on request (owner, or anyone on a group film). */
  app.post<{ Params: { id: string } }>("/films/:id/vertical", { config: renderLimit }, async (request, reply) => {
    const film = await prisma.film.findFirst({
      where: { id: request.params.id, ...visibleFilm(getUserId(request)) },
      select: { id: true, userId: true, videoAssetId: true, verticalAssetId: true }
    });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    if (!film.videoAssetId) return fail(reply, 409, "FILM_NOT_READY");
    if (!film.verticalAssetId) await enqueueFilmRender(prisma, film, { vertical: true });
    return reply.code(202).send({ id: film.id });
  });

  /** Public link for a solo film of an adult; the same link is returned while it is active. */
  app.post<{ Params: { id: string } }>("/films/:id/share-link", async (request, reply) => {
    const userId = getUserId(request);
    const film = await prisma.film.findFirst({
      where: { id: request.params.id, userId },
      select: {
        id: true,
        kind: true,
        videoAssetId: true,
        user: { select: { birthMonth: true, birthYear: true } },
        story: { select: { group: true } },
        // Frames with other people: a shared photo, or a frame of a film with friends.
        frames: {
          where: { OR: [{ sharedMomentId: { not: null } }, { moment: { story: { group: true } } }] },
          select: { id: true },
          take: 1
        },
        shareLinks: { where: { revokedAt: null }, select: { token: true }, take: 1 }
      }
    });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    if (!film.videoAssetId) return fail(reply, 409, "FILM_NOT_READY");
    const allowed = canSharePublicly({
      kind: film.kind,
      hasSharedFrames: film.frames.length > 0 || Boolean(film.story?.group),
      ownerAge: getAge({ month: film.user.birthMonth, year: film.user.birthYear })
    });
    if (!allowed) return fail(reply, 403, "SHARE_NOT_ALLOWED");

    const appUrl = getEnv().APP_URL;
    const existing = film.shareLinks[0];
    if (existing) return reply.send({ url: shareUrl(appUrl, existing.token) } satisfies ShareLinkResponse);
    const token = generateToken();
    await prisma.shareLink.create({ data: { token, userId, filmId: film.id } });
    void recordStat("share_link.created");
    return reply.code(201).send({ url: shareUrl(appUrl, token) } satisfies ShareLinkResponse);
  });

  /** Turns the public link off; the page then says the link is no longer active. */
  app.delete<{ Params: { id: string } }>("/films/:id/share-link", async (request, reply) => {
    const film = await prisma.film.findFirst({ where: { id: request.params.id, userId: getUserId(request) }, select: { id: true } });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    await prisma.shareLink.updateMany({ where: { filmId: film.id, revokedAt: null }, data: { revokedAt: new Date() } });
    return reply.code(204).send();
  });

  /** A master film from 1–9 frames the user picked in the Galerija (own frames, shared photos they are on). */
  app.post("/films/master", { config: renderLimit }, async (request, reply) => {
    const parsed = createMasterFilmRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const env = getEnv();
    const userId = getUserId(request);
    if ((await countRecentMasterFilms(userId)) >= env.MASTER_FILMS_PER_DAY) {
      return fail(reply, 429, "MASTER_FILM_LIMIT_REACHED");
    }
    const requested = parsed.data.frames;
    const available = await loadAvailableFrames(userId, {
      momentIds: requested.flatMap((frame) => ("momentId" in frame ? [frame.momentId] : [])),
      sharedMomentIds: requested.flatMap((frame) => ("sharedMomentId" in frame ? [frame.sharedMomentId] : []))
    });
    const frames = checkMasterFrames(requested, available);
    if (!frames) return fail(reply, 422, "FRAME_NOT_AVAILABLE");

    const film = await prisma.$transaction(async (tx) => {
      // Checked again under a lock, so parallel requests cannot all pass the daily limit.
      await lockKey(tx, `master:${userId}`);
      if ((await countRecentMasterFilms(userId, new Date(), tx)) >= env.MASTER_FILMS_PER_DAY) return null;
      const created = await tx.film.create({
        data: {
          userId,
          kind: "MASTER",
          frames: { create: frames.map((frame, position) => ({ position, ...frame })) }
        }
      });
      // A manual job: it counts towards MASTER_FILMS_PER_DAY.
      await enqueueFilmRender(tx, created, { manual: true });
      return created;
    });
    if (!film) return fail(reply, 429, "MASTER_FILM_LIMIT_REACHED");
    void recordStat("master.created");
    return reply.code(201).send({ id: film.id });
  });

  /** Deletes one of the user's master films (story and group films go with their story or photo). */
  app.delete<{ Params: { id: string } }>("/films/:id", async (request, reply) => {
    const film = await prisma.film.findFirst({
      where: { id: request.params.id, userId: getUserId(request), kind: "MASTER" },
      select: filmVideos
    });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    const keys = await prisma.$transaction((tx) => deleteFilms(tx, [film]));
    await deleteObjects(keys).catch((error: unknown) => request.log.error({ err: error }, "Film files not deleted"));
    return reply.code(204).send();
  });

  /** Makes a failed film again (the owner of the film). */
  app.post<{ Params: { id: string } }>("/films/:id/retry", { config: renderLimit }, async (request, reply) => {
    const film = await prisma.film.findFirst({
      where: { id: request.params.id, userId: getUserId(request), status: "FAILED" },
      select: { id: true, userId: true }
    });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    await prisma.$transaction(async (tx) => {
      await tx.film.update({ where: { id: film.id }, data: { status: "PENDING" } });
      await enqueueFilmRender(tx, film);
    });
    return reply.code(202).send({ id: film.id });
  });
}
