import { AppShell } from "../components/app-shell";
import screen from "../components/screen.module.css";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { AccountView } from "./account-view";
import styles from "./account-view.module.css";

export default async function AccountPage() {
  const messages = getMessages(await getRequestLocale());

  return (
    <AppShell back="/story">
      <div className={screen.page}>
        <span className={screen.eyebrow}>{messages.nav.account}</span>
        <h1 className={screen.title}>{messages.account.title}</h1>
        <div className={styles.panel}>
          <AccountView />
        </div>
      </div>
    </AppShell>
  );
}
