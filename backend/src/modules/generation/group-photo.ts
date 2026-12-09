import { randomUUID } from "node:crypto";

import { findAnyScene, getAge, sharedPhotoAge } from "@sffl/shared";

import { getEnv } from "../../config/env.js";
import { toDeliveryImage } from "../../lib/images.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { deleteObjects, getObject, mediaKey, putObject } from "../../lib/storage.js";
import { onMomentPhotoReady } from "../films/data.js";
import { sceneTitle } from "../shared/service.js";
import { checkGroup } from "../story/group.js";
import { isOutOfAttempts, saveOrRemove, workerLostError } from "./job-runs.js";
import { weakestScore } from "./likeness.js";
import { ensureAgedPortrait, ensureFaceTraits } from "./past-moment.js";
import { getPackshotFor } from "./product-reference.js";
import { buildSharedPhotoPrompt } from "./prompt.js";
import { ProviderError, type AiProvider } from "./providers/index.js";
import type { GeneratedImage, ImageInput } from "./providers/types.js";
import { groupQualityVerdict, isBetterCandidate, likenessVerdict, qaFields, type Verdict } from "./quality.js";
import { nextRetryDelay } from "./retry.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

async function cancel(jobId: string, errorCode: string) {
  await prisma.generationJob.update({
    where: { id: jobId },
    data: { status: "CANCELED", finishedAt: new Date(), lockedBy: null, errorCode }
  });
}

/**
 * One frame of a film with friends (client document of 2026-12-09): the author and every participant on one photo,
 * everyone at their own age for Danas and at the frame's age for Juče and Jednog dana. The same group generation as
 * the shared photo (likeness of everyone, group quality check, one extra candidate). Who may be on it is checked
 * again here: a friend who withdrew the consent, ended the friendship or no longer fits the age rules stops the frame.
 */
export async function processGroupPhotoJob(jobId: string, provider: AiProvider, logger: Logger): Promise<void> {
  const startedAt = Date.now();
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    include: {
      moment: {
        include: {
          scene: { include: { translations: true } },
          story: {
            select: {
              id: true,
              userId: true,
              deletedAt: true,
              user: { select: { deletedAt: true, locale: true } },
              participants: { orderBy: { joinedAt: "asc" }, select: { userId: true, user: { select: { deletedAt: true } } } }
            }
          }
        }
      }
    }
  });
  const moment = job.moment;
  if (!moment || moment.story.deletedAt || moment.story.user.deletedAt) {
    await cancel(job.id, "INVALID_JOB");
    return;
  }
  const story = moment.story;
  const friendIds = story.participants.filter((participant) => !participant.user.deletedAt).map((p) => p.userId);

  try {
    if (isOutOfAttempts(job)) throw workerLostError();
    if (friendIds.length === 0) throw new ProviderError("GROUP_NOT_POSSIBLE", false, "No friends left on the film");
    const group = await checkGroup(story.userId, friendIds);
    if (!group.ok) throw new ProviderError("GROUP_NOT_POSSIBLE", false, group.error);

    // Author first, then friends in the order they were chosen. For Juče each person's reference is their portrait at
    // the frame's age (the two-step idea of single past moments); for Danas and Jednog dana today's photo.
    const portraits = moment.period === "YESTERDAY";
    const model = provider.name === "mock" ? "mock" : getEnv().GEMINI_IMAGE_MODEL;
    const people: { id: string; currentAge: number; targetAge: number; reference: ImageInput }[] = [];
    for (const member of group.members) {
      const asset = await prisma.mediaAsset.findFirst({
        where: { userId: member.id, kind: "SOURCE_PHOTO", deletedAt: null },
        orderBy: { createdAt: "desc" }
      });
      if (!asset) throw new ProviderError("NO_SOURCE_PHOTO", false);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: member.id }, select: { birthMonth: true, birthYear: true } });
      const currentAge = getAge({ month: user.birthMonth, year: user.birthYear });
      const targetAge = sharedPhotoAge(moment.period, currentAge, moment.targetAge) ?? currentAge;
      const photo = { data: await getObject(asset.storageKey), mimeType: asset.contentType };
      let reference: ImageInput = photo;
      if (portraits) {
        const traits = await ensureFaceTraits(provider, asset, photo);
        reference = await ensureAgedPortrait({ provider, model, source: asset, image: photo, targetAge, currentAge, traits });
      }
      people.push({ id: member.id, currentAge, targetAge, reference });
    }
    const [first, ...others] = people;
    if (!first || others.length === 0) throw new ProviderError("GROUP_NOT_POSSIBLE", false, "No friends left on the film");

    const env = getEnv();
    const packshot = await getPackshotFor(moment.period, {
      current: env.PRODUCT_REFERENCE_IMAGE,
      past: env.PRODUCT_REFERENCE_IMAGE_PAST
    });
    const productImage = packshot.image;
    const catalogScene = findAnyScene(moment.sceneId);
    const title = sceneTitle(moment.scene, "sr");
    const prompt = buildSharedPhotoPrompt({
      scenePrompt: moment.scene.aiPrompt ?? catalogScene?.prompt ?? moment.sceneId,
      territory: moment.scene.territory,
      moment: catalogScene && "moment" in catalogScene ? catalogScene.moment : undefined,
      gag: catalogScene && "gag" in catalogScene ? catalogScene.gag : undefined,
      pastPackshot: packshot.past,
      period: moment.period,
      people: people.map(({ currentAge, targetAge }) => ({ currentAge, targetAge })),
      portraitReferences: portraits,
      productReference: Boolean(productImage),
      productPlacement: catalogScene?.productPlacement
    });

    const generate = () =>
      provider.generatePhoto({
        sourceImage: first.reference.data,
        sourceMimeType: first.reference.mimeType,
        personReferences: others.map((person) => person.reference),
        productImage,
        prompt,
        label: { sceneTitle: title, targetAge: first.targetAge, period: moment.period }
      });
    // A portrait already shows the age on the photo; today's photo is compared across the years.
    const score = async (image: GeneratedImage) =>
      weakestScore(
        await Promise.all(
          people.map((person) =>
            provider
              .rateLikeness({
                reference: person.reference,
                generated: { data: image.image, mimeType: image.mimeType },
                targetAge: person.targetAge,
                currentAge: portraits ? person.targetAge : person.currentAge,
                group: true
              })
              .catch(() => null)
          )
        )
      );
    const evaluate = async (candidate: GeneratedImage): Promise<Verdict | null> => {
      const likeness = await score(candidate);
      if (!env.PHOTO_QA_CHECK) return likenessVerdict(likeness);
      const report = await provider
        .checkGroupQuality({
          generated: { data: candidate.image, mimeType: candidate.mimeType },
          people: people.length,
          ages: people.map((person) => person.targetAge),
          period: moment.period,
          product: productImage
        })
        .catch(() => null);
      return report
        ? groupQualityVerdict(report, { people: people.length, productExpected: Boolean(productImage), likeness })
        : likenessVerdict(likeness);
    };

    let result = await generate();
    let verdict = await evaluate(result);
    let candidates = 1;
    if (verdict && !verdict.pass) {
      logger.info({ jobId: job.id, problems: verdict.problems }, "Group frame failed the quality check, generating another candidate");
      for (const problem of verdict.problems) void recordStat("shared_photo.qa_failed", { dimension: problem });
      void recordStat("shared_photo.second_candidate");
      const second = await generate().catch(() => null);
      if (second) candidates = 2;
      const secondVerdict = second ? await evaluate(second) : null;
      if (second && isBetterCandidate(secondVerdict, verdict)) {
        result = second;
        verdict = secondVerdict;
      }
    }

    const image = await toDeliveryImage(result.image);
    const storageKey = mediaKey(story.userId, "photo", randomUUID(), image.extension);
    await putObject(storageKey, image.buffer, image.contentType);

    // Someone left (or was removed) while the frame was made, or a newer run started: this photo must not be shown.
    const [stillThere, newerRun, momentNow] = await Promise.all([
      prisma.storyParticipant.count({ where: { storyId: story.id, userId: { in: others.map((person) => person.id) } } }),
      prisma.generationJob.count({
        where: {
          momentId: moment.id,
          id: { not: job.id },
          createdAt: { gt: job.createdAt },
          status: { in: ["QUEUED", "IN_PROGRESS", "SUCCEEDED"] }
        }
      }),
      prisma.moment.findUnique({ where: { id: moment.id }, select: { photoAssetId: true } })
    ]);
    if (!momentNow || stillThere < others.length || newerRun > 0) {
      await deleteObjects([storageKey]).catch(() => undefined);
      await cancel(job.id, newerRun > 0 ? "SUPERSEDED" : "PARTICIPANTS_CHANGED");
      return;
    }

    await saveOrRemove(storageKey, () =>
      prisma.$transaction(async (tx) => {
        const asset = await tx.mediaAsset.create({
          data: {
            userId: story.userId,
            kind: "GENERATED_PHOTO",
            storageKey,
            contentType: image.contentType,
            byteSize: image.buffer.length,
            width: image.width,
            height: image.height
          }
        });
        await tx.moment.update({ where: { id: moment.id }, data: { photoAssetId: asset.id, status: "PHOTO_READY" } });
        await tx.generationJob.update({
          where: { id: job.id },
          data: {
            status: "SUCCEEDED",
            outputAssetId: asset.id,
            provider: provider.name,
            ...qaFields(verdict, candidates),
            finishedAt: new Date(),
            lockedBy: null,
            errorCode: null,
            errorMessage: null
          }
        });
      })
    );
    if (momentNow.photoAssetId) {
      const previous = await prisma.mediaAsset.delete({ where: { id: momentNow.photoAssetId } }).catch(() => null);
      if (previous) await deleteObjects([previous.storageKey]).catch(() => undefined);
    }
    logger.info({ jobId: job.id, momentId: moment.id, people: people.length }, "Group frame generated");
    void recordStat("photo.generated", { dimension: moment.period });
    void recordStat("photo.duration_ms", { dimension: moment.period, by: Date.now() - startedAt });
    await onMomentPhotoReady(moment.id, { changed: true }).catch((error: unknown) =>
      logger.error({ err: error, momentId: moment.id }, "Films not queued after the group frame")
    );
  } catch (error) {
    const retryable = error instanceof ProviderError ? error.retryable : true;
    const code = error instanceof ProviderError ? error.code : "INTERNAL_ERROR";
    const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
    logger.error({ jobId: job.id, code, attempt: job.attempts, err: error }, "Group frame failed");

    if (retryable && job.attempts < job.maxAttempts) {
      await prisma.generationJob.update({
        where: { id: job.id },
        data: {
          status: "QUEUED",
          runAfter: new Date(Date.now() + nextRetryDelay(error, job.attempts)),
          lockedBy: null,
          lockedAt: null,
          errorCode: code,
          errorMessage: message
        }
      });
      return;
    }
    const current = await prisma.moment.findUnique({ where: { id: moment.id }, select: { photoAssetId: true } });
    await prisma.$transaction([
      prisma.generationJob.update({
        where: { id: job.id },
        data: { status: "FAILED", finishedAt: new Date(), lockedBy: null, errorCode: code, errorMessage: message }
      }),
      prisma.moment.update({
        where: { id: moment.id },
        data: { status: current?.photoAssetId ? "PHOTO_READY" : "FAILED" }
      })
    ]);
    void recordStat("photo.failed", { dimension: code });
    await onMomentPhotoReady(moment.id, { changed: false }).catch((failure: unknown) =>
      logger.error({ err: failure, momentId: moment.id }, "Story film not queued after a failed group frame")
    );
  }
}
