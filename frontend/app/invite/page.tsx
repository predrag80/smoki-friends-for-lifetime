import type { Metadata } from "next";

import { AuthShell } from "../components/auth-shell";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { InviteView } from "./invite-view";

type PageProps = { searchParams: Promise<{ token?: string }> };

/**
 * Invite links are also shared through Viber, WhatsApp and SMS: the preview is the same for every link (branded image,
 * general text, never a name or a face), and the page is not indexed.
 */
export async function generateMetadata(): Promise<Metadata> {
  const messages = getMessages(await getRequestLocale());
  const title = messages.invite.metaTitle;
  const description = messages.invite.metaDescription;
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://app.smoki.local"),
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", images: [{ url: "/share/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: ["/share/og.png"] }
  };
}

export default async function InvitePage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { token } = await searchParams;

  return (
    <AuthShell title={messages.invite.title}>
      <InviteView token={token ?? ""} />
    </AuthShell>
  );
}
