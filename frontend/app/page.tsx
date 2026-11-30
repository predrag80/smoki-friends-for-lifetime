import { lifePeriods } from "@sffl/shared";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "./components/app-shell";
import screen from "./components/screen.module.css";
import { getMessages } from "./lib/messages";
import { momentFrameImage } from "./lib/placeholders";
import { getRequestLocale } from "./lib/request-locale";
import { SESSION_COOKIE_NAME } from "./lib/session-cookie";
import styles from "./home.module.css";

/** Landing page for visitors; signed-in users go straight to their story. */
export default async function HomePage() {
  if ((await cookies()).get(SESSION_COOKIE_NAME)) redirect("/story");

  const messages = getMessages(await getRequestLocale());
  const home = messages.home;

  return (
    <AppShell guest>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroText}>
            <span className={styles.eyebrow}>{home.eyebrow}</span>
            <h1 className={styles.headline}>
              {home.headline}
              <br />
              <em>{home.headlineAccent}</em>
            </h1>
            <p className={styles.lead}>
              {home.lead[0]}
              <br />
              {home.lead[1]}
            </p>
          </div>

          <ol className={styles.triptych} aria-label={home.triptychLabel}>
            {lifePeriods.map((period) => (
              <li key={period}>
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element -- static placeholder illustration */}
                  <img src={momentFrameImage("MUSIC", period)} alt="" />
                  <figcaption>{messages.story.periods[period]}</figcaption>
                </figure>
              </li>
            ))}
          </ol>

          <div className={styles.heroActions}>
            <Link href="/register" className={screen.yellow}>
              {home.cta}
            </Link>
            <Link href="/example" className={styles.exampleLink}>
              {home.example}
            </Link>
            <p className={styles.login}>
              {home.haveAccount} <Link href="/login">{messages.nav.login}</Link>
            </p>
          </div>
        </div>
      </section>

      <section className={`${screen.page} ${screen.wide} ${styles.how}`}>
        <h2 className={screen.sectionTitle}>{home.howTitle}</h2>
        <ol className={styles.steps}>
          {home.steps.map((step, index) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.stepNumber} aria-hidden="true">
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
        <p className={screen.note}>{home.friendsNote}</p>
        <p className={`${screen.mini} ${styles.minAge}`}>{home.minAge}</p>
      </section>
    </AppShell>
  );
}
