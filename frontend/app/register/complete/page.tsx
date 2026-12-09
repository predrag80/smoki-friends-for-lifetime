import type { Metadata } from "next";

import { AuthShell } from "../../components/auth-shell";
import { getMessages } from "../../lib/messages";
import { getRequestLocale } from "../../lib/request-locale";
import { CompleteSignupForm } from "./complete-form";

/** Opened with a one-time token: never indexed. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

type PageProps = { searchParams: Promise<{ t?: string }> };

export default async function CompleteSignupPage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { t } = await searchParams;

  return (
    <AuthShell title={messages.complete.title}>
      <CompleteSignupForm token={t ?? ""} />
    </AuthShell>
  );
}
