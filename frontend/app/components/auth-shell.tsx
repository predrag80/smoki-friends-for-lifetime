import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { BrandBar } from "./brand-bar";
import { LegalFooter } from "./legal-footer";
import screen from "./screen.module.css";
import styles from "./auth-shell.module.css";

type AuthShellProps = {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
};

/** Sign-in, sign-up and confirmation screens: the brand bar and the form straight on the cream background. */
export async function AuthShell({ title, subtitle, children }: AuthShellProps) {
  const messages = getMessages(await getRequestLocale());
  return (
    <div className={styles.page}>
      <BrandBar tagline={messages.nav.tagline} />
      <main className={styles.main}>
        <h1 className={screen.title}>{title}</h1>
        {subtitle ? <p className={screen.description}>{subtitle}</p> : null}
        <div className={styles.body}>{children}</div>
      </main>
      <LegalFooter items={messages.nav.legal} />
    </div>
  );
}
