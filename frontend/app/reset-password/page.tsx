import type { Metadata } from "next";

import { AuthShell } from "../components/auth-shell";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { ResetPasswordForm } from "./reset-password-form";

/** Opened with a one-time token: never indexed. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

type PageProps = { searchParams: Promise<{ token?: string }> };

export default async function ResetPasswordPage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { token } = await searchParams;

  return (
    <AuthShell title={messages.reset.title}>
      <ResetPasswordForm token={token ?? ""} />
    </AuthShell>
  );
}
