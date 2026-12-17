import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/700.css";
import "@fontsource-variable/ibm-plex-sans";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PolaroidsArt, StepArt } from "./components/landing-art";
import screen from "./components/screen.module.css";
import { getMessages } from "./lib/messages";
import { getRequestLocale } from "./lib/request-locale";
import { SESSION_COOKIE_NAME } from "./lib/session-cookie";
import styles from "./home.module.css";

/** Landing page for visitors (client design "01.01 Dobrodošlica"); signed-in users go straight to their story. */
export default async function HomePage() {
  if ((await cookies()).get(SESSION_COOKIE_NAME)) redirect("/story");

  const messages = getMessages(await getRequestLocale());
  const home = messages.home;

  return (
    <main className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroText}>
            <p className={styles.eyebrow}>{home.eyebrow}</p>
            <h1 className={styles.headline}>
              <span>{home.headline}</span> {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
              <img src="/landing/smoki-logo.webp" alt="Smoki" width={800} height={343} /> <span>{home.headlineEnd}</span>
            </h1>
            <p className={styles.lead}>{home.lead}</p>
          </div>

          <div className={styles.heroArt}>
            <PolaroidsArt label={home.triptychLabel} />
          </div>

          <div className={styles.heroActions}>
            <Link href="/register" className={screen.yellow}>
              {home.cta}
            </Link>
            <Link href="/login" className={styles.login}>
              {home.haveAccount}
            </Link>
          </div>

          <div className={styles.brand}>
            <p className={styles.motto}>{home.motto}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
            <img src="/landing/smoki-logo.webp" alt="Smoki" width={800} height={343} />
            <p className={styles.tagline}>{messages.nav.tagline}</p>
          </div>
        </div>
      </section>

      <section className={styles.how}>
        <p className={styles.howEyebrow}>{home.howEyebrow}</p>
        <h2 className={styles.howTitle}>{home.howTitle}</h2>
        <ol className={styles.steps}>
          {home.steps.map((step, index) => (
            <li key={step.title}>
              <StepArt step={index} />
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>

        <div className={styles.ready}>
          <h2>{home.readyTitle}</h2>
          <Link href="/register" className={screen.primary}>
            {home.cta}
          </Link>
          <Link href="/example" className={screen.textButton}>
            {home.example}
          </Link>
        </div>

        <footer className={styles.footer}>
          <p>{home.minAge}</p>
          <p>{home.campaign}</p>
        </footer>
      </section>
    </main>
  );
}
