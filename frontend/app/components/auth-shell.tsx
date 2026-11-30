import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { BrandBar } from "./brand-bar";
import styles from "./auth-shell.module.css";

type AuthShellProps = {
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: React.ReactNode;
};

/** Sign-in, sign-up and confirmation screens: light Smoki bar and a white card with the form. */
export async function AuthShell({ title, subtitle, wide, children }: AuthShellProps) {
  const messages = getMessages(await getRequestLocale());
  return (
    <div className={styles.page}>
      <BrandBar tagline={messages.nav.tagline} />
      <main className={styles.main}>
        <section className={wide ? `${styles.card} ${styles.wide}` : styles.card}>
          <span className={styles.eyebrow}>{messages.nav.tagline}</span>
          <h1 className={styles.title}>{title}</h1>
          {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
          <div className={styles.body}>{children}</div>
        </section>
      </main>
    </div>
  );
}
