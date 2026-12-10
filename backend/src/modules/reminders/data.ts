import { getEnv } from "../../config/env.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { issueAuthToken } from "../auth/accounts.js";
import { displayName } from "../shared/service.js";
import { filmReadyMessage, MOMENT_NAMES, reminderMessage } from "./emails.js";
import { chooseReminder, isCampaignActive, REMINDER_GAP_MS, REMINDER_MAX, type ReminderKind } from "./service.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

const UNSUBSCRIBE_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const LINKS: Record<ReminderKind, string> = { FIRST_STORY: "/story", NEW_MOMENT: "/story", INVITE_FRIEND: "/people" };

/** "Tvoj film je spreman" once per story film, after its first render (a service message, no consent needed). */
export async function notifyFilmReady(filmId: string, logger: Logger): Promise<void> {
  const film = await prisma.film.findUnique({
    where: { id: filmId },
    select: {
      kind: true,
      notifiedAt: true,
      storyId: true,
      story: {
        select: {
          moment: true,
          deletedAt: true,
          // A film with friends: everyone on it is told.
          participants: { select: { user: { select: { email: true, locale: true, deletedAt: true } } } }
        }
      },
      user: { select: { email: true, username: true, locale: true, deletedAt: true } }
    }
  });
  if (!film || film.kind !== "STORY" || film.notifiedAt || !film.storyId || !film.story || film.story.deletedAt || film.user.deletedAt) {
    return;
  }
  // Claim first, so two renders never send two emails.
  const claimed = await prisma.film.updateMany({ where: { id: filmId, notifiedAt: null }, data: { notifiedAt: new Date() } });
  if (claimed.count === 0) return;
  const link = `${getEnv().APP_URL}/story/result?story=${encodeURIComponent(film.storyId)}`;
  const moment = MOMENT_NAMES[film.story.moment] ?? film.story.moment;
  const author = displayName(film.user);
  const people = [
    { ...film.user, author: undefined },
    ...film.story.participants.map((participant) => ({ ...participant.user, author }))
  ].filter((person) => !person.deletedAt);
  for (const person of people) {
    const sent = await sendMail(filmReadyMessage(person.locale, person.email, link, moment, person.author), logger);
    if (sent) void recordStat("email.film_ready");
  }
}

/**
 * Sends the reminders that are due (worker, every REMINDER_INTERVAL_MINUTES): only users with an active marketing
 * consent and a verified email, only during the campaign. Returns how many were sent.
 */
export async function sendReminders(
  logger: Logger,
  options: { now?: Date; pageSize?: number; /** Only these accounts (checks and support). */ userIds?: string[] } = {}
): Promise<number> {
  const env = getEnv();
  const now = options.now ?? new Date();
  const pageSize = options.pageSize ?? 200;
  if (!env.REMINDERS_ENABLED || !isCampaignActive(now, env.CAMPAIGN_START, env.CAMPAIGN_END)) return 0;
  const gapAgo = new Date(now.getTime() - REMINDER_GAP_MS);
  let sent = 0;
  let cursor: string | undefined;

  for (;;) {
    const users = await prisma.user.findMany({
      where: {
        ...(options.userIds ? { id: { in: options.userIds } } : {}),
        deletedAt: null,
        emailVerifiedAt: { not: null },
        consents: { some: { type: "MARKETING", revokedAt: null } },
        // Not within a week of the last reminder (the rest of the rules are checked below).
        reminders: { none: { sentAt: { gt: gapAgo } } }
      },
      orderBy: { id: "asc" },
      take: pageSize,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: {
        id: true,
        email: true,
        locale: true,
        createdAt: true,
        reminders: { select: { kind: true, sentAt: true } },
        stories: {
          where: { deletedAt: null },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true, _count: { select: { moments: { where: { photoAssetId: { not: null } } } } } }
        },
        ownedSharedMoment: { select: { id: true } },
        _count: { select: { sharedParticipations: true } }
      }
    });
    if (users.length === 0) break;
    cursor = users.at(-1)?.id;

    for (const user of users) {
      if (user.reminders.length >= REMINDER_MAX) continue;
      const kind = chooseReminder({
        now,
        registeredAt: user.createdAt,
        sent: user.reminders,
        lastStoryAt: user.stories[0]?.createdAt ?? null,
        hasCompleteStory: user.stories.some((story) => story._count.moments === 3),
        onSharedPhoto: Boolean(user.ownedSharedMoment) || user._count.sharedParticipations > 0
      });
      if (!kind) continue;

      const token = await issueAuthToken("UNSUBSCRIBE", { userId: user.id, ttlMs: UNSUBSCRIBE_TTL_MS });
      await prisma.reminderLog.create({ data: { userId: user.id, kind, sentAt: now } });
      const ok = await sendMail(
        reminderMessage(kind, user.locale, user.email, `${env.APP_URL}${LINKS[kind]}`, {
          pageUrl: `${env.APP_URL}/unsubscribe?token=${encodeURIComponent(token)}`,
          oneClickUrl: `${env.API_URL.replace(/\/$/, "")}/reminders/unsubscribe?token=${encodeURIComponent(token)}`
        }),
        logger
      );
      if (ok) {
        sent += 1;
        void recordStat("reminder.sent", { dimension: kind });
      }
    }
    if (users.length < pageSize) break;
  }
  if (sent > 0) logger.info({ sent }, "Reminder emails sent");
  return sent;
}
