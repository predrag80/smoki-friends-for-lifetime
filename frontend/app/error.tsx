"use client";

import Link from "next/link";

import { useMessages } from "./components/messages-provider";
import screen from "./components/screen.module.css";

/** A screen that failed to render: the app's message with "try again" instead of a blank page. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useMessages().messages.pageErrors;
  return (
    <main className={screen.page}>
      <div className={screen.stack} role="alert">
        <h1 className={screen.title}>{t.errorTitle}</h1>
        <p className={screen.description}>{t.errorText}</p>
        <button type="button" className={screen.primary} onClick={() => retry()}>
          {t.retry}
        </button>
        <Link className={screen.secondary} href="/">
          {t.home}
        </Link>
      </div>
    </main>
  );
}
