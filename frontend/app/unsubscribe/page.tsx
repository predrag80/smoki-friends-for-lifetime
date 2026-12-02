import type { Metadata } from "next";

import { AuthShell } from "../components/auth-shell";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { Unsubscribe } from "./unsubscribe";

type PageProps = { searchParams: Promise<{ token?: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Link from the footer of reminder emails; unsubscribing needs a tap (link scanners must not unsubscribe anyone). */
export default async function UnsubscribePage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { token } = await searchParams;
  return (
    <AuthShell title={messages.unsubscribe.title}>
      <Unsubscribe token={token ?? ""} />
    </AuthShell>
  );
}
