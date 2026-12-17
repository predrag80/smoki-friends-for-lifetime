import { lifePeriods } from "@sffl/shared";
import { cookies } from "next/headers";
import Link from "next/link";

import { AppShell } from "../components/app-shell";
import { FilmPreview } from "../components/film-preview";
import screen from "../components/screen.module.css";
import { getMessages } from "../lib/messages";
import { momentFrameImage } from "../lib/placeholders";
import { getRequestLocale } from "../lib/request-locale";
import { SESSION_COOKIE_NAME } from "../lib/session-cookie";

/** "Pogledaj primer": one example story (fictional person) so visitors see the result before signing up. */
export default async function ExamplePage() {
  const messages = getMessages(await getRequestLocale());
  const example = messages.example;
  const signedIn = Boolean((await cookies()).get(SESSION_COOKIE_NAME));
  const frames = lifePeriods.map((period, index) => ({
    src: momentFrameImage("MUSIC", period),
    period: messages.story.periods[period],
    caption: example.captions[index]
  }));

  return (
    <AppShell guest={!signedIn} back="/">
      <div className={screen.page}>
        <span className={screen.eyebrow}>{example.eyebrow}</span>
        <h1 className={screen.title}>{example.title}</h1>
        <p className={screen.description}>{example.intro}</p>
        <FilmPreview frames={frames} note={messages.film.example} />
        <div className={screen.section}>
          <ol className={screen.frames}>
            {frames.map((frame) => (
              <li key={frame.period} className={screen.frame}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static placeholder illustration */}
                <img src={frame.src} alt="" />
                <span className={screen.frameLabel}>{frame.period}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className={screen.section}>
          <Link href={signedIn ? "/story" : "/register"} className={screen.primary}>
            {example.cta}
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
