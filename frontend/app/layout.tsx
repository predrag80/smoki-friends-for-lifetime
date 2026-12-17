import "@fontsource/bebas-neue";
import "@fontsource-variable/nunito";
import "@fontsource-variable/roboto";
import type { Metadata, Viewport } from "next";

import { MessagesProvider } from "./components/messages-provider";
import "./globals.css";
import { localeToHtmlLang } from "./lib/locale";
import { getMessages } from "./lib/messages";
import { getRequestLocale } from "./lib/request-locale";
import { Providers } from "./providers";

export async function generateMetadata(): Promise<Metadata> {
  const messages = getMessages(await getRequestLocale());
  return { title: messages.appName, description: messages.tagline };
}

export const viewport: Viewport = { themeColor: "#de211f", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getRequestLocale();

  return (
    <html lang={localeToHtmlLang(locale)}>
      <body>
        <Providers>
          <MessagesProvider locale={locale} messages={getMessages(locale)}>
            {children}
          </MessagesProvider>
        </Providers>
      </body>
    </html>
  );
}
