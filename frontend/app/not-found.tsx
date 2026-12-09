import Link from "next/link";

import { AuthShell } from "./components/auth-shell";
import screen from "./components/screen.module.css";
import { getMessages } from "./lib/messages";
import { getRequestLocale } from "./lib/request-locale";

/** Unknown addresses: the app's own page instead of Next's English 404. */
export default async function NotFound() {
  const t = getMessages(await getRequestLocale()).pageErrors;
  return (
    <AuthShell title={t.notFoundTitle} subtitle={t.notFoundText}>
      <Link className={screen.primary} href="/">
        {t.home}
      </Link>
    </AuthShell>
  );
}
