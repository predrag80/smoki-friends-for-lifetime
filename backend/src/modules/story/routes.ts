import { randomUUID } from "node:crypto";

import {
  createStoryRequestSchema,
  GENERATION_WINDOW_MS,
  getAge,
  masterFilmsLeft,
  regenerateMomentRequestSchema,
  sceneFitsFrame,
  storiesLeft,
  type CreateStoryResponse,
  type GroupOptionsResponse,
  type StoryResponse,
  type StoryStatusResponse
} from "@sffl/shared";
import type { FastifyInstance, FastifyReply } from "fastify";

import { getEnv } from "../../config/env.js";
import { withCostMeter } from "../../lib/cost-meter.js";
import { PhotoRejectedError, prepareSourcePhoto } from "../../lib/images.js";
import { prisma } from "../../lib/prisma.js";
import { lockKey } from "../../lib/locks.js";
import { acquireProviderSlot } from "../../lib/provider-gate.js";
import { mediaKey, putObject } from "../../lib/storage.js";
import { loadMe } from "../auth/load-me.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { aiCapReachedInTx, aiGuard } from "../generation/ai-guard.js";
import { isEmailAllowed, parseAllowedEmails } from "../generation/guard.js";
import { countRecentPhotoJobs } from "../generation/jobs.js";
import { getAiProvider, ProviderError } from "../generation/providers/index.js";
import type { FaceCheckResult } from "../generation/providers/types.js";
import { regenerationAge } from "../generation/rules.js";
import { loadSharedSection } from "../shared/data.js";
import { countRecentMasterFilms, loadMasterFilms } from "../films/data.js";
import { toFilmDto } from "../films/service.js";
import { countRecentStories, deleteStory, loadStories, loadStoryStatus } from "./data.js";
import { checkGroup, checkGroupFrames, countRecentGroupStories, groupOptions, storyMembers } from "./group.js";
import { removeFromGroupStory } from "./participants.js";
import { sendStoredFile } from "../../lib/send-media.js";
import { recordRejection, recordStat } from "../../lib/stats.js";
import { limits, takeLimit } from "../../lib/throttle.js";
import { checkStoryFrames, mediaUrl, toStoryDto } from "./service.js";

function fail(reply: FastifyReply, status: number, error: string) {
  // Logged so rejected uploads and generations can be explained from the server logs.
  reply.log.info({ status, code: error }, "Story request rejected");
  recordRejection(error);
  return reply.code(status).send({ error });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const FACE_CHECK_ATTEMPTS = 3;

/** Face check with short retries on quota/availability errors; the user is waiting, so keep it under ~10 s. */
async function checkFaceWithRetry(image: Buffer, mimeType: string): Promise<FaceCheckResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await getAiProvider().checkFace(image, mimeType);
    } catch (error) {
      const retryable = error instanceof ProviderError && error.retryable;
      if (!retryable || attempt >= FACE_CHECK_ATTEMPTS) throw error;
      await sleep(1500 * attempt);
    }
  }
}

async function latestSourcePhoto(userId: string) {
  return prisma.mediaAsset.findFirst({
    where: { userId, kind: "SOURCE_PHOTO", deletedAt: null },
    orderBy: { createdAt: "desc" }
  });
}

async function loadUser(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { birthMonth: true, birthYear: true, locale: true, email: true, emailVerifiedAt: true, username: true }
  });
}

export async function storyRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** Polled while something is made; the app loads GET /story again only when `version` changes. */
  app.get("/story/status", async (request): Promise<StoryStatusResponse> => loadStoryStatus(getUserId(request)));

  /** Everything the story screens need: the user's stories (newest first), photo, limits and shared moments. */
  app.get("/story", async (request): Promise<StoryResponse> => {
    const env = getEnv();
    const userId = getUserId(request);
    const user = await loadUser(userId);
    const currentAge = getAge({ month: user.birthMonth, year: user.birthYear });
    const [me, photo, stories, recentStories, recentGroupStories, masterFilms, recentMasterFilms] = await Promise.all([
      loadMe(userId),
      latestSourcePhoto(userId),
      loadStories(userId, currentAge),
      countRecentStories(userId),
      countRecentGroupStories(userId, new Date(Date.now() - GENERATION_WINDOW_MS)),
      loadMasterFilms(userId, currentAge),
      countRecentMasterFilms(userId)
    ]);
    const urls = { apiUrl: env.API_URL, appUrl: env.APP_URL };
    const dtoOptions = { ...urls, locale: user.locale, dailyLimit: env.GENERATIONS_PER_PERIOD_PER_DAY };

    return {
      canCreate: me.readiness.canCreate,
      aiAllowed: isEmailAllowed(user.email, parseAllowedEmails(env.AI_ALLOWED_EMAILS)),
      currentAge,
      sourcePhoto: photo ? { id: photo.id, url: mediaUrl(env.API_URL, photo.id) } : null,
      stories: stories.map((story) => toStoryDto(story, dtoOptions)),
      storiesLeft: storiesLeft(recentStories, env.STORIES_PER_DAY),
      groupStoriesLeft: Math.max(0, env.GROUP_STORIES_PER_DAY - recentGroupStories),
      masterFilms: masterFilms.map((film) => toFilmDto(film, urls)),
      masterFilmsLeft: masterFilmsLeft(recentMasterFilms, env.MASTER_FILMS_PER_DAY),
      limits: {
        generationsPerPeriodPerDay: env.GENERATIONS_PER_PERIOD_PER_DAY,
        storiesPerDay: env.STORIES_PER_DAY,
        groupStoriesPerDay: env.GROUP_STORIES_PER_DAY,
        masterFilmsPerDay: env.MASTER_FILMS_PER_DAY
      },
      shared: await loadSharedSection(userId, user)
    };
  });

  /** Upload of the face photo: technical check, metadata removal, AI face check, private storage. */
  app.post("/photos", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } }, async (request, reply) => {
    const env = getEnv();
    const userId = getUserId(request);
    // Already at registration: photo consent (and the guardian's, below the consent age), no verified email needed.
    const me = await loadMe(userId);
    if (!me.readiness.canUploadPhoto) return fail(reply, 403, "NOT_READY");
    const guard = await aiGuard(userId, { checkCap: false });
    if (guard) return fail(reply, guard.status, guard.code);

    const file = await request.file();
    if (!file) return fail(reply, 400, "PHOTO_MISSING");

    let upload: Buffer;
    try {
      upload = await file.toBuffer();
    } catch (error) {
      if ((error as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE") return fail(reply, 413, "PHOTO_TOO_LARGE");
      throw error;
    }

    let prepared: Awaited<ReturnType<typeof prepareSourcePhoto>>;
    try {
      prepared = await prepareSourcePhoto(upload, { minDimension: env.PHOTO_MIN_DIMENSION });
    } catch (error) {
      if (error instanceof PhotoRejectedError) {
        void recordStat("photo.rejected", { dimension: error.code });
        return fail(reply, 422, error.code);
      }
      throw error;
    }

    // Counted only for photos that reach the paid face check; a photo the face check refuses counts too.
    const uploads = me.user.emailVerified ? env.PHOTO_UPLOADS_PER_DAY : env.PHOTO_UPLOADS_PER_DAY_UNVERIFIED;
    if (!(await takeLimit(limits.photoUploads(userId, uploads)))) return fail(reply, 429, "UPLOAD_LIMIT_REACHED");
    if (!(await acquireProviderSlot())) return fail(reply, 503, "FACE_CHECK_UNAVAILABLE");
    let faceCheck;
    try {
      faceCheck = await withCostMeter(
        () => checkFaceWithRetry(prepared.buffer, prepared.contentType),
        (microUsd) => recordStat("cost.micro_usd", { dimension: "UPLOAD", by: microUsd })
      );
    } catch (error) {
      if (error instanceof ProviderError && error.code === "FACE_CHECK_REFUSED") {
        void recordStat("photo.rejected", { dimension: "FACE_CHECK_REFUSED" });
        return fail(reply, 422, "FACE_CHECK_REFUSED");
      }
      request.log.error({ err: error }, "Face check failed");
      return fail(reply, 503, "FACE_CHECK_UNAVAILABLE");
    }
    if (!faceCheck.ok) {
      void recordStat("photo.rejected", { dimension: faceCheck.reason });
      return fail(reply, 422, faceCheck.reason);
    }

    const storageKey = mediaKey(userId, "source", randomUUID(), "jpg");
    await putObject(storageKey, prepared.buffer, prepared.contentType);
    const asset = await prisma.mediaAsset.create({
      data: {
        userId,
        kind: "SOURCE_PHOTO",
        storageKey,
        contentType: prepared.contentType,
        byteSize: prepared.buffer.length,
        width: prepared.width,
        height: prepared.height
      }
    });

    void recordStat("photo.uploaded");
    return reply.code(201).send({ id: asset.id, url: mediaUrl(env.API_URL, asset.id) });
  });

  /** A new story: the Smoki moment and one frame per period (scene and age), with all photo jobs at once. */
  app.post("/stories", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    const parsed = createStoryRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const env = getEnv();
    const userId = getUserId(request);
    if (!(await loadMe(userId)).readiness.canCreate) return fail(reply, 403, "NOT_READY");
    const guard = await aiGuard(userId, { checkCap: true });
    if (guard) return fail(reply, guard.status, guard.code);
    const { moment, frames, friends } = parsed.data;
    const since = new Date(Date.now() - GENERATION_WINDOW_MS);
    if (friends) {
      if ((await countRecentGroupStories(userId, since)) >= env.GROUP_STORIES_PER_DAY) {
        return fail(reply, 429, "GROUP_STORY_LIMIT_REACHED");
      }
    } else if ((await countRecentStories(userId)) >= env.STORIES_PER_DAY) {
      return fail(reply, 429, "STORY_LIMIT_REACHED");
    }

    const [user, photo, scenes] = await Promise.all([
      loadUser(userId),
      latestSourcePhoto(userId),
      prisma.scene.findMany({
        where: { id: { in: frames.map((frame) => frame.sceneId) } },
        select: { id: true, minAge: true, maxAge: true, isActive: true, moment: true, period: true }
      })
    ]);
    if (!photo) return fail(reply, 409, "NO_SOURCE_PHOTO");

    const currentAge = getAge({ month: user.birthMonth, year: user.birthYear });
    const sceneMap = new Map(scenes.map((scene) => [scene.id, scene]));
    if (friends) {
      // A film with friends (client document of 2026-12-09): everyone ready, friends, allowed together, and every
      // frame possible for everyone.
      const group = await checkGroup(userId, friends);
      if (!group.ok) return fail(reply, group.error === "FRIENDS_CONSENT_REQUIRED" ? 403 : 422, group.error);
      const frameProblem = checkGroupFrames(moment, frames, group.members.map((member) => member.age), sceneMap);
      if (frameProblem) return fail(reply, 422, frameProblem);
    } else {
      const problem = checkStoryFrames(moment, frames, currentAge, sceneMap);
      if (problem) return fail(reply, 422, problem.error);
    }

    // The limits are checked again under a lock, so parallel requests cannot all pass them (each story is 3 AI
    // photos); so are the friends, who may have changed meanwhile.
    const story = await prisma.$transaction(async (tx) => {
      await lockKey(tx, `stories:${userId}`);
      if (friends) {
        if ((await countRecentGroupStories(userId, since, tx)) >= env.GROUP_STORIES_PER_DAY) return "GROUP_STORY_LIMIT_REACHED";
        const group = await checkGroup(userId, friends, tx);
        if (!group.ok) return group.error;
      } else if ((await countRecentStories(userId, new Date(), tx)) >= env.STORIES_PER_DAY) {
        return "STORY_LIMIT_REACHED";
      }
      if (await aiCapReachedInTx(tx, frames.length)) return "AI_DAILY_CAP_REACHED";
      return tx.story.create({
        data: {
          userId,
          moment,
          group: Boolean(friends),
          participants: friends ? { create: friends.map((friendId) => ({ userId: friendId })) } : undefined,
          moments: {
            create: frames.map((frame) => ({
              userId,
              period: frame.period,
              targetAge: frame.targetAge,
              sceneId: frame.sceneId,
              sourcePhotoId: photo.id,
              status: "PHOTO_PENDING" as const,
              jobs: {
                create: {
                  userId,
                  type: "PHOTO" as const,
                  inputAssetId: photo.id,
                  maxAttempts: env.GENERATION_MAX_ATTEMPTS
                }
              }
            }))
          }
        }
      });
    });
    if (typeof story === "string") {
      const status = story === "FRIENDS_CONSENT_REQUIRED" ? 403 : story === "GROUP_NOT_POSSIBLE" ? 422 : 429;
      return fail(reply, status, story);
    }
    void recordStat(friends ? "story.group_created" : "story.created", { dimension: moment });
    return reply.code(201).send({ id: story.id } satisfies CreateStoryResponse);
  });

  /** Deletes a story with its frames and files (not possible while one of its photos is being made). */
  app.delete<{ Params: { id: string } }>("/stories/:id", async (request, reply) => {
    const result = await deleteStory(getUserId(request), request.params.id, request.log);
    if (result === "NOT_FOUND") return fail(reply, 404, "NOT_FOUND");
    if (result === "GENERATION_IN_PROGRESS") return fail(reply, 409, "GENERATION_IN_PROGRESS");
    void recordStat("story.deleted");
    return reply.code(204).send();
  });

  /** The author removes a friend from a film with friends; the frames are made again without them. */
  app.delete<{ Params: { id: string; userId: string } }>("/stories/:id/participants/:userId", async (request, reply) => {
    const story = await prisma.story.findFirst({
      where: { id: request.params.id, userId: getUserId(request), group: true, deletedAt: null },
      select: { id: true }
    });
    if (!story) return fail(reply, 404, "NOT_FOUND");
    const result = await removeFromGroupStory(story.id, request.params.userId, request.log);
    if (result === "NOT_FOUND") return fail(reply, 404, "NOT_PARTICIPANT");
    return reply.code(204).send();
  });

  /** A friend leaves a film another person made with them (client document: anyone may leave a film). */
  app.delete<{ Params: { id: string } }>("/stories/:id/participation", async (request, reply) => {
    const result = await removeFromGroupStory(request.params.id, getUserId(request), request.log);
    if (result === "NOT_FOUND") return fail(reply, 404, "NOT_PARTICIPANT");
    return reply.code(204).send();
  });

  /** What a film with these friends allows (ages for Juče and Jednog dana, Danas scenes), before it is planned. */
  app.get<{ Querystring: { friends?: string } }>("/stories/group-options", async (request, reply) => {
    const env = getEnv();
    const userId = getUserId(request);
    const friends = (request.query.friends ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    const group = await checkGroup(userId, friends);
    if (!group.ok) return fail(reply, group.error === "FRIENDS_CONSENT_REQUIRED" ? 403 : 422, group.error);
    const recent = await countRecentGroupStories(userId, new Date(Date.now() - GENERATION_WINDOW_MS));
    const answer: GroupOptionsResponse = {
      friends: group.members.slice(1).map((member) => ({ userId: member.id, name: member.name })),
      ...(await groupOptions(group.members.map((member) => member.age))),
      groupStoriesLeft: Math.max(0, env.GROUP_STORIES_PER_DAY - recent)
    };
    return reply.send(answer);
  });

  /** New photo for one frame of a story (optionally another scene and/or age), within the daily limit. */
  const regenerateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };
  app.post<{ Params: { id: string } }>("/moments/:id/regenerate", { config: regenerateLimit }, async (request, reply) => {
    const parsed = regenerateMomentRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "INVALID_BODY", issues: parsed.error.issues });

    const env = getEnv();
    const userId = getUserId(request);
    if (!(await loadMe(userId)).readiness.canCreate) return fail(reply, 403, "NOT_READY");

    const moment = await prisma.moment.findFirst({
      where: { id: request.params.id, userId },
      include: { jobs: { orderBy: { createdAt: "desc" }, take: 1 }, story: { select: { moment: true, group: true } } }
    });
    // Only the author (the moment's owner) makes a frame again; a friend on the film cannot.
    if (!moment) return fail(reply, 404, "NOT_FOUND");

    const latest = moment.jobs[0];
    if (latest && (latest.status === "QUEUED" || latest.status === "IN_PROGRESS")) {
      return fail(reply, 409, "GENERATION_IN_PROGRESS");
    }
    if ((await countRecentPhotoJobs(moment.id)) >= env.GENERATIONS_PER_PERIOD_PER_DAY) {
      return fail(reply, 429, "DAILY_LIMIT_REACHED");
    }
    const guard = await aiGuard(userId, { checkCap: true });
    if (guard) return fail(reply, guard.status, guard.code);

    const sceneId = parsed.data.sceneId ?? moment.sceneId;
    const [user, photo, scene] = await Promise.all([
      loadUser(userId),
      latestSourcePhoto(userId),
      prisma.scene.findUnique({ where: { id: sceneId } })
    ]);
    if (!photo) return fail(reply, 409, "NO_SOURCE_PHOTO");
    // Another scene must belong to the story's moment and this period ("Zameni kadar").
    if (scene && !sceneFitsFrame(scene, moment.story.moment, moment.period)) return fail(reply, 422, "SCENE_NOT_AVAILABLE");

    // The age the user asked for, otherwise the same age (same younger/older self) when the scene allows it.
    const choice = regenerationAge({
      period: moment.period,
      currentAge: getAge({ month: user.birthMonth, year: user.birthYear }),
      scene,
      keepAge: moment.targetAge,
      requestedAge: parsed.data.targetAge
    });
    if ("error" in choice) return fail(reply, 422, choice.error);
    const targetAge = choice.age;

    // A film with friends: everyone must still be allowed on it, and the new age or scene must fit everyone.
    const groupFriends = moment.story.group ? (await storyMembers(moment.storyId)).friendIds : null;
    if (groupFriends) {
      const group = await checkGroup(userId, groupFriends);
      if (!group.ok) return fail(reply, group.error === "FRIENDS_CONSENT_REQUIRED" ? 403 : 422, group.error);
      const frame = { period: moment.period, sceneId, targetAge };
      const frameProblem = checkGroupFrames(
        moment.story.moment,
        [frame],
        group.members.map((member) => member.age),
        new Map(scene ? [[scene.id, scene]] : [])
      );
      if (frameProblem) return fail(reply, 422, frameProblem);
    }

    // Checked again under a lock: parallel requests must not queue more photos than the limit allows.
    const blocked = await prisma.$transaction(async (tx) => {
      await lockKey(tx, `moment:${moment.id}`);
      const current = await tx.generationJob.findFirst({
        where: { momentId: moment.id },
        orderBy: { createdAt: "desc" },
        select: { status: true }
      });
      if (current && (current.status === "QUEUED" || current.status === "IN_PROGRESS")) return "GENERATION_IN_PROGRESS";
      if ((await countRecentPhotoJobs(moment.id, new Date(), tx)) >= env.GENERATIONS_PER_PERIOD_PER_DAY) {
        return "DAILY_LIMIT_REACHED";
      }
      if (groupFriends && !(await checkGroup(userId, groupFriends, tx)).ok) return "GROUP_NOT_POSSIBLE";
      if (await aiCapReachedInTx(tx, 1)) return "AI_DAILY_CAP_REACHED";
      await tx.moment.update({
        where: { id: moment.id },
        data: {
          targetAge,
          sceneId,
          sourcePhotoId: photo.id,
          status: "PHOTO_PENDING",
          jobs: {
            create: { userId, type: "PHOTO", inputAssetId: photo.id, maxAttempts: env.GENERATION_MAX_ATTEMPTS }
          }
        }
      });
      return null;
    });
    if (blocked) {
      return fail(reply, blocked === "GENERATION_IN_PROGRESS" ? 409 : blocked === "GROUP_NOT_POSSIBLE" ? 422 : 429, blocked);
    }
    void recordStat("photo.regenerated", {
      dimension: sceneId !== moment.sceneId ? "SCENE" : targetAge !== moment.targetAge ? "OTHER_AGE" : "SAME"
    });
    return reply.code(202).send({ id: moment.id });
  });

  /**
   * Streams a stored file to its owner, and a shared photo and its group film to everyone on it. Range requests
   * (206) let browsers seek in videos; Safari needs them to play MP4 at all.
   */
  app.get<{ Params: { id: string } }>("/media/:id", async (request, reply) => {
    const userId = getUserId(request);
    const onSharedMoment = { OR: [{ ownerId: userId }, { participants: { some: { userId } } }] };
    const onGroupStory = { deletedAt: null, user: { deletedAt: null }, participants: { some: { userId } } };
    const asset = await prisma.mediaAsset.findFirst({
      where: {
        id: request.params.id,
        deletedAt: null,
        OR: [
          { userId },
          { sharedPhotoFor: { participants: { some: { userId } } } },
          { filmVideoFor: { sharedMoment: onSharedMoment } },
          // The 9:16 version of a group film belongs to the owner, but everyone on it may ask for it and share it.
          { filmVerticalFor: { sharedMoment: onSharedMoment } },
          // Frames and films of a film with friends: everyone on it.
          { photoForMoment: { story: onGroupStory } },
          { filmVideoFor: { story: onGroupStory } },
          { filmVerticalFor: { story: onGroupStory } }
        ]
      }
    });
    if (!asset) return fail(reply, 404, "NOT_FOUND");

    // A media id always points to the same file (a new photo or film gets a new id), so browsers may keep it.
    await sendStoredFile(request, reply, asset, "private, max-age=31536000, immutable");
    return reply;
  });
}
