import { NEWS_LIMIT, newsInspirations, type NewsItem, type NewsKind, type NewsResponse } from "@sffl/shared";

export type NewsInput = {
  now: Date;
  seenAt: Date | null;
  invites: { id: string; from: string; scene: string; createdAt: Date }[];
  joined: { id: string; name: string; joinedAt: Date }[];
  storyFilms: { id: string; storyId: string; moment: string; storyCreatedAt: Date; readyAt: Date }[];
  sharedFilms: { id: string; scene: string; readyAt: Date }[];
  masterFilms: { id: string; readyAt: Date }[];
  /** Friend invites to this account, and this account's invites that were accepted. */
  friendInvites: { id: string; from: string; createdAt: Date }[];
  friendsConnected: { id: string; name: string; at: Date }[];
  /** Films with friends another person made with this user: when started, and when their film was ready. */
  groupFilms: { storyId: string; author: string; moment: string; startedAt: Date; filmId: string | null; readyAt: Date | null }[];
  /** When the first story got all three frames, if the user has no shared moment yet ("Neko ti nedostaje?"). */
  inviteFriendAt: Date | null;
};

type Draft = { id: string; kind: NewsKind; at: Date; values: Record<string, string>; href: string };

/** Novosti, newest first; items newer than the last visit are unread. */
export function buildNews(input: NewsInput): NewsResponse {
  const drafts: Draft[] = [
    ...input.invites.map((invite) => ({
      id: `invite:${invite.id}`,
      kind: "INVITE" as const,
      at: invite.createdAt,
      values: { from: invite.from, scene: invite.scene },
      href: "/people"
    })),
    ...input.joined.map((person) => ({
      id: `joined:${person.id}`,
      kind: "FRIEND_JOINED" as const,
      at: person.joinedAt,
      values: { name: person.name },
      href: "/people"
    })),
    ...input.storyFilms.map((film) => ({
      id: `film:${film.id}`,
      kind: "STORY_FILM" as const,
      at: film.readyAt,
      values: { moment: film.moment, created: film.storyCreatedAt.toISOString() },
      href: `/story/result?story=${encodeURIComponent(film.storyId)}`
    })),
    ...input.sharedFilms.map((film) => ({
      id: `film:${film.id}`,
      kind: "SHARED_FILM" as const,
      at: film.readyAt,
      values: { scene: film.scene },
      href: "/people"
    })),
    ...input.masterFilms.map((film) => ({
      id: `film:${film.id}`,
      kind: "MASTER_FILM" as const,
      at: film.readyAt,
      values: {},
      href: "/films"
    })),
    ...input.friendInvites.map((invite) => ({
      id: `friend-invite:${invite.id}`,
      kind: "FRIEND_INVITE" as const,
      at: invite.createdAt,
      values: { from: invite.from },
      href: "/people"
    })),
    ...input.friendsConnected.map((friend) => ({
      id: `friend:${friend.id}`,
      kind: "FRIEND_CONNECTED" as const,
      at: friend.at,
      values: { name: friend.name },
      href: "/people"
    })),
    ...input.groupFilms.flatMap((film) => {
      const href = `/story/result?story=${encodeURIComponent(film.storyId)}`;
      const values = { name: film.author, moment: film.moment };
      return [
        { id: `group-start:${film.storyId}`, kind: "GROUP_FILM_STARTED" as const, at: film.startedAt, values, href },
        ...(film.filmId && film.readyAt
          ? [{ id: `film:${film.filmId}`, kind: "GROUP_FILM_READY" as const, at: film.readyAt, values, href }]
          : [])
      ];
    }),
    ...(input.inviteFriendAt
      ? [{ id: "invite-friend", kind: "INVITE_FRIEND" as const, at: input.inviteFriendAt, values: {}, href: "/people" }]
      : []),
    ...newsInspirations
      .filter((card) => new Date(`${card.from}T00:00:00Z`) <= input.now)
      .map((card) => ({
        id: `inspiration:${card.id}`,
        kind: "INSPIRATION" as const,
        at: new Date(`${card.from}T00:00:00Z`),
        values: { id: card.id },
        href: card.href
      }))
  ];

  const items: NewsItem[] = drafts
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, NEWS_LIMIT)
    .map((draft) => ({
      ...draft,
      at: draft.at.toISOString(),
      unread: input.seenAt === null || draft.at > input.seenAt
    }));
  return { items, unread: items.filter((item) => item.unread).length };
}
