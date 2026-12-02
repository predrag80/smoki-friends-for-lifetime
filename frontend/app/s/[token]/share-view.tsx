"use client";

import type { PublicFilm } from "@sffl/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { useMessages } from "../../components/messages-provider";
import playerStyles from "../../components/film-player.module.css";
import screen from "../../components/screen.module.css";
import { apiFetch } from "../../lib/api";

/** The shared film and an invitation to make one's own story. */
export function ShareView({ token, signedIn }: { token: string; signedIn: boolean }) {
  const { messages } = useMessages();
  const p = messages.sharePage;
  const film = useQuery({
    queryKey: ["share", token],
    queryFn: () => apiFetch<PublicFilm>(`/share/${encodeURIComponent(token)}`),
    retry: false
  });

  return (
    <div className={screen.page}>
      <span className={screen.eyebrow}>{p.eyebrow}</span>
      <h1 className={screen.title}>{p.title}</h1>
      <p className={screen.description}>{p.intro}</p>

      {film.isPending ? (
        <p className={screen.mini} role="status">
          {p.loading}
        </p>
      ) : film.data ? (
        <figure className={playerStyles.player}>
          <video controls playsInline preload="metadata" poster="/share/og.png" src={film.data.videoUrl} aria-label={p.player} />
        </figure>
      ) : (
        <p className={screen.note}>{p.inactive}</p>
      )}

      <div className={screen.stack}>
        <Link className={screen.primary} href={signedIn ? "/story" : "/register"}>
          {p.cta}
        </Link>
        <Link className={screen.textButton} href="/example">
          {p.how}
        </Link>
      </div>
    </div>
  );
}
