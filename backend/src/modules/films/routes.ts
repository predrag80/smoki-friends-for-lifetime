import { createMasterFilmRequestSchema } from "@sffl/shared";
import type { FastifyInstance, FastifyReply } from "fastify";

import { getEnv } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { deleteObjects } from "../../lib/storage.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { countRecentMasterFilms, deleteFilms, enqueueFilmRender, loadAvailableFrames } from "./data.js";
import { checkMasterFrames } from "./service.js";

function fail(reply: FastifyReply, status: number, error: string) {
  reply.log.info({ status, code: error }, "Film request rejected");
  return reply.code(status).send({ error });
}

export async function filmRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** A master film from 1–9 frames the user picked in the Galerija (own frames, shared photos they are on). */
  app.post("/films/master", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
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
    return reply.code(201).send({ id: film.id });
  });

  /** Deletes one of the user's master films (story and group films go with their story or photo). */
  app.delete<{ Params: { id: string } }>("/films/:id", async (request, reply) => {
    const film = await prisma.film.findFirst({
      where: { id: request.params.id, userId: getUserId(request), kind: "MASTER" },
      select: { id: true, videoAssetId: true }
    });
    if (!film) return fail(reply, 404, "FILM_NOT_FOUND");
    const keys = await prisma.$transaction((tx) => deleteFilms(tx, [film]));
    await deleteObjects(keys).catch((error: unknown) => request.log.error({ err: error }, "Film files not deleted"));
    return reply.code(204).send();
  });

  /** Makes a failed film again (the owner of the film). */
  app.post<{ Params: { id: string } }>("/films/:id/retry", async (request, reply) => {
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
