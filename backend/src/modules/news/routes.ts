import type { NewsResponse } from "@sffl/shared";
import type { FastifyInstance } from "fastify";

import { prisma } from "../../lib/prisma.js";
import { getUserId, requireUser } from "../auth/require-user.js";
import { addressedToFilter, displayName, sceneTitle } from "../shared/service.js";
import { buildNews } from "./service.js";

const ready = { readyAt: { not: null } } as const;
const personName = { select: { username: true, email: true, deletedAt: true } } as const;
const scene = { select: { id: true, territory: true, translations: { select: { locale: true, title: true } } } } as const;

export async function newsRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /** Novosti: invites, friends who joined, finished films and campaign cards, with the unread count. */
  app.get("/news", async (request): Promise<NewsResponse> => {
    const userId = getUserId(request);
    const now = new Date();
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true, locale: true, newsSeenAt: true }
    });
    const onShared = { OR: [{ ownerId: userId }, { participants: { some: { userId } } }] };
    const [friendInvites, friendsConnected, groupStories, friendCount] = await Promise.all([
      prisma.friendInvite.findMany({
        where: { status: "PENDING", expiresAt: { gt: now }, inviter: { deletedAt: null }, ...addressedToFilter({ id: userId, ...user }) },
        select: { id: true, createdAt: true, inviter: personName }
      }),
      prisma.friendInvite.findMany({
        where: { inviterId: userId, status: "ACCEPTED", respondedAt: { not: null }, invitee: { deletedAt: null } },
        select: { id: true, respondedAt: true, invitee: personName }
      }),
      prisma.story.findMany({
        where: { group: true, deletedAt: null, user: { deletedAt: null }, participants: { some: { userId } } },
        select: { id: true, moment: true, createdAt: true, user: personName, film: { select: { id: true, readyAt: true } } }
      }),
      prisma.friendship.count({ where: { OR: [{ userAId: userId }, { userBId: userId }] } })
    ]);
    const [invites, mine, stories, sharedFilms, masterFilms, joinedElsewhere] = await Promise.all([
      prisma.sharedInvite.findMany({
        where: {
          status: "PENDING",
          expiresAt: { gt: now },
          ...addressedToFilter({ id: userId, ...user }),
          sharedMoment: { ownerId: { not: userId }, owner: { deletedAt: null }, participants: { none: { userId } } }
        },
        select: { id: true, createdAt: true, sharedMoment: { select: { owner: personName, scene } } }
      }),
      prisma.sharedMoment.findUnique({
        where: { ownerId: userId },
        select: { participants: { select: { id: true, joinedAt: true, user: personName } } }
      }),
      prisma.story.findMany({
        where: { userId, deletedAt: null },
        select: {
          id: true,
          moment: true,
          createdAt: true,
          film: { select: { id: true, readyAt: true } },
          moments: { where: { photoAssetId: { not: null } }, select: { id: true } }
        }
      }),
      prisma.film.findMany({
        where: { kind: "SHARED", ...ready, sharedMoment: onShared },
        select: { id: true, readyAt: true, sharedMoment: { select: { scene } } }
      }),
      prisma.film.findMany({ where: { userId, kind: "MASTER", ...ready }, select: { id: true, readyAt: true } }),
      prisma.sharedParticipant.count({ where: { userId } })
    ]);

    const storyFilms = stories.flatMap((story) =>
      story.film?.readyAt
        ? [{ id: story.film.id, storyId: story.id, moment: story.moment, storyCreatedAt: story.createdAt, readyAt: story.film.readyAt }]
        : []
    );
    // "Neko ti nedostaje?" once a story has all three frames and the user is on no shared photo yet.
    const complete = storyFilms.filter((film) => stories.find((story) => story.id === film.storyId)?.moments.length === 3);
    const inviteFriendAt =
      !mine && joinedElsewhere === 0 && friendCount === 0 && complete.length > 0
        ? new Date(Math.min(...complete.map((film) => film.readyAt.getTime())))
        : null;

    return buildNews({
      now,
      seenAt: user.newsSeenAt,
      invites: invites.map((invite) => ({
        id: invite.id,
        from: displayName(invite.sharedMoment.owner),
        scene: sceneTitle(invite.sharedMoment.scene, user.locale),
        createdAt: invite.createdAt
      })),
      joined: (mine?.participants ?? [])
        .filter((participant) => !participant.user.deletedAt)
        .map((participant) => ({ id: participant.id, name: displayName(participant.user), joinedAt: participant.joinedAt })),
      storyFilms,
      sharedFilms: sharedFilms.flatMap((film) =>
        film.readyAt && film.sharedMoment ? [{ id: film.id, scene: sceneTitle(film.sharedMoment.scene, user.locale), readyAt: film.readyAt }] : []
      ),
      masterFilms: masterFilms.flatMap((film) => (film.readyAt ? [{ id: film.id, readyAt: film.readyAt }] : [])),
      friendInvites: friendInvites.map((invite) => ({
        id: invite.id,
        from: displayName(invite.inviter),
        createdAt: invite.createdAt
      })),
      friendsConnected: friendsConnected.flatMap((invite) =>
        invite.invitee && invite.respondedAt
          ? [{ id: invite.id, name: displayName(invite.invitee), at: invite.respondedAt }]
          : []
      ),
      groupFilms: groupStories.map((story) => ({
        storyId: story.id,
        author: displayName(story.user),
        moment: story.moment,
        startedAt: story.createdAt,
        filmId: story.film?.id ?? null,
        readyAt: story.film?.readyAt ?? null
      })),
      inviteFriendAt
    });
  });

  /** Opening Novosti marks everything up to now as read. */
  app.post("/news/seen", async (request, reply) => {
    await prisma.user.update({ where: { id: getUserId(request) }, data: { newsSeenAt: new Date() } });
    return reply.code(204).send();
  });
}
