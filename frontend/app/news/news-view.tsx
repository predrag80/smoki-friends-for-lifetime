"use client";

import type { NewsItem, NewsKind, NewsResponse } from "@sffl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clapperboard, Film, Sparkles, UserCheck, UserPlus, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import styles from "../films/library.module.css";
import { apiFetch, errorCode } from "../lib/api";
import { errorMessage, format, type Messages } from "../lib/messages";
import { newsQueryKey, storyDate } from "../lib/story";

const icons: Record<NewsKind, LucideIcon> = {
  INVITE: UserPlus,
  FRIEND_JOINED: UserCheck,
  STORY_FILM: Clapperboard,
  SHARED_FILM: Users,
  MASTER_FILM: Film,
  INVITE_FRIEND: UserPlus,
  INSPIRATION: Sparkles,
  FRIEND_INVITE: UserPlus,
  FRIEND_CONNECTED: UserCheck,
  GROUP_FILM_STARTED: Users,
  GROUP_FILM_READY: Clapperboard
};

/** Text and button of one item; inspiration cards come from the campaign copy by id. */
function itemText(messages: Messages, item: NewsItem): { text: string; detail?: string; cta: string } {
  const n = messages.news;
  switch (item.kind) {
    case "INVITE":
      return { text: format(n.invite, { from: item.values.from ?? "", scene: item.values.scene ?? "" }), cta: n.inviteCta };
    case "FRIEND_JOINED":
      return { text: format(n.friendJoined, { name: item.values.name ?? "" }), cta: n.peopleCta };
    case "STORY_FILM": {
      const moment = messages.moments[item.values.moment as keyof Messages["moments"]] ?? "";
      return { text: format(n.storyFilm, { moment, date: storyDate(item.values.created ?? item.at) }), cta: n.filmCta };
    }
    case "SHARED_FILM":
      return { text: format(n.sharedFilm, { scene: item.values.scene ?? "" }), cta: n.filmCta };
    case "MASTER_FILM":
      return { text: n.masterFilm, cta: n.filmCta };
    case "INVITE_FRIEND":
      return { text: n.inviteFriend, detail: n.inviteFriendText, cta: n.inviteFriendCta };
    case "FRIEND_INVITE":
      return { text: format(n.friendInvite, { from: item.values.from ?? "" }), cta: n.peopleCta };
    case "FRIEND_CONNECTED":
      return { text: format(n.friendConnected, { name: item.values.name ?? "" }), cta: n.peopleCta };
    case "GROUP_FILM_STARTED":
    case "GROUP_FILM_READY": {
      const moment = messages.moments[item.values.moment as keyof Messages["moments"]] ?? "";
      const text = item.kind === "GROUP_FILM_READY" ? n.groupFilmReady : n.groupFilmStarted;
      return { text: format(text, { name: item.values.name ?? "", moment }), cta: n.filmCta };
    }
    case "INSPIRATION": {
      const card = n.inspirations[item.values.id ?? ""];
      return card ? { text: card.title, detail: card.text, cta: card.cta } : { text: "", cta: "" };
    }
  }
}

/** "Novosti": what changed for the user, newest first. Opening it marks everything as read. */
export function NewsView() {
  const { messages } = useMessages();
  const n = messages.news;
  const queryClient = useQueryClient();
  const news = useQuery({ queryKey: newsQueryKey, queryFn: () => apiFetch<NewsResponse>("/news"), retry: false });
  const seen = useMutation({
    mutationFn: () => apiFetch("/news/seen", { method: "POST" }),
    // The list keeps its marks for this visit; only the badge in the header is cleared.
    onSuccess: () => queryClient.setQueryData<NewsResponse>(newsQueryKey, (data) => (data ? { ...data, unread: 0 } : data))
  });
  const marked = useRef(false);

  useEffect(() => {
    if (news.data && !marked.current) {
      marked.current = true;
      if (news.data.unread > 0) seen.mutate();
    }
  }, [news.data, seen]);

  return (
    <div className={screen.page}>
      <span className={screen.eyebrow}>{n.eyebrow}</span>
      <h1 className={screen.title}>{n.title}</h1>
      <p className={screen.description}>{n.intro}</p>
      {news.isPending ? (
        <p className={screen.mini} role="status">
          {n.loading}
        </p>
      ) : news.isError ? (
        <p className={screen.error} role="alert">
          {errorMessage(messages, errorCode(news.error))}
        </p>
      ) : news.data.items.length ? (
        <ul className={styles.news}>
          {news.data.items.map((item) => {
            const Icon = icons[item.kind];
            const { text, detail, cta } = itemText(messages, item);
            return (
              <li key={item.id}>
                <Link className={item.unread ? styles.newsItem : `${styles.newsItem} ${styles.newsRead}`} href={item.href}>
                  <span className={styles.newsIcon}>
                    <Icon aria-hidden="true" />
                  </span>
                  <span>
                    <strong>
                      {item.unread ? <span className={screen.visuallyHidden}>{n.unread}: </span> : null}
                      {text}
                    </strong>
                    {detail ? <span>{detail}</span> : null}
                    <span className={styles.newsTime}>{storyDate(item.at)}</span>
                    <span className={styles.newsCta}>{cta}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${screen.note} ${screen.section}`}>{n.empty}</p>
      )}
    </div>
  );
}
