import type { Metadata } from "next";
import { cookies } from "next/headers";

import { AppShell } from "../../components/app-shell";
import { getMessages } from "../../lib/messages";
import { getRequestLocale } from "../../lib/request-locale";
import { SESSION_COOKIE_NAME } from "../../lib/session-cookie";
import { ShareView } from "./share-view";

type PageProps = { params: Promise<{ token: string }> };

/**
 * Public page of a shared film (phase 7). The metadata is the same for every link: a branded image and a general
 * text, so link previews (WhatsApp, Viber…) never show a face, and search engines do not index the page.
 */
export async function generateMetadata(): Promise<Metadata> {
  const messages = getMessages(await getRequestLocale());
  const title = messages.sharePage.metaTitle;
  const description = messages.sharePage.metaDescription;
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://app.smoki.local"),
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", images: [{ url: "/share/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: ["/share/og.png"] }
  };
}

export default async function SharePage({ params }: PageProps) {
  const { token } = await params;
  const signedIn = Boolean((await cookies()).get(SESSION_COOKIE_NAME));
  return (
    <AppShell guest={!signedIn}>
      <ShareView token={token} signedIn={signedIn} />
    </AppShell>
  );
}
