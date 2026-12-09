import type { Metadata } from "next";

import { AuthShell } from "../components/auth-shell";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { VerifyEmail } from "./verify-email";

/** Opened with a one-time token: never indexed. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

type PageProps = { searchParams: Promise<{ token?: string; invite?: string }> };

export default async function VerifyEmailPage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { token, invite } = await searchParams;

  return (
    <AuthShell title={messages.verify.title}>
      <VerifyEmail token={token ?? ""} invite={invite ?? null} />
    </AuthShell>
  );
}
