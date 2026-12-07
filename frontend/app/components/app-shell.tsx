"use client";

import type { NewsResponse } from "@sffl/shared";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronLeft, Clapperboard, House, Images, UserRound, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { apiFetch } from "../lib/api";
import { format } from "../lib/messages";
import { newsQueryKey } from "../lib/story";
import styles from "./app-shell.module.css";
import { useMessages } from "./messages-provider";
import { PendingInviteNotice } from "./pending-invite-notice";

type Tab = { href: string; label: string; icon: LucideIcon; prefixes: string[] };

type AppShellProps = {
  children: React.ReactNode;
  /** Shows a back button to this path (on phones it takes the logo's place). */
  back?: string;
  /** Signed-out pages: no tabs, a login link instead of news and account. */
  guest?: boolean;
};

/**
 * Mobile-first frame of the app (V2 prototype): header with logo, news and account; a bottom tab bar on phones and
 * the same tabs in the header on desktop.
 */
export function AppShell({ children, back, guest = false }: AppShellProps) {
  const { messages } = useMessages();
  const nav = messages.nav;
  const pathname = usePathname();
  const news = useQuery({
    queryKey: newsQueryKey,
    queryFn: () => apiFetch<NewsResponse>("/news"),
    enabled: !guest,
    retry: false,
    refetchInterval: 60_000
  });
  const unread = news.data?.unread ?? 0;

  const tabs: Tab[] = [
    { href: "/story", label: nav.story, icon: House, prefixes: ["/story"] },
    { href: "/people", label: nav.people, icon: Users, prefixes: ["/people"] },
    { href: "/films", label: nav.films, icon: Clapperboard, prefixes: ["/films"] },
    { href: "/gallery", label: nav.gallery, icon: Images, prefixes: ["/gallery"] }
  ];
  const isActive = (tab: Tab) => tab.prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  const tabLinks = (linkClass: string, activeClass: string) =>
    tabs.map((tab) => {
      const active = isActive(tab);
      const Icon = tab.icon;
      return (
        <Link
          key={tab.href}
          href={tab.href}
          className={active ? `${linkClass} ${activeClass}` : linkClass}
          aria-current={active ? "page" : undefined}
        >
          <Icon aria-hidden="true" strokeWidth={active ? 2.5 : 1.8} />
          <span>{tab.label}</span>
        </Link>
      );
    });

  return (
    <div className={guest ? `${styles.shell} ${styles.guest}` : styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          {back ? (
            <Link href={back} className={`${styles.iconButton} ${styles.back}`} aria-label={nav.back}>
              <ChevronLeft aria-hidden="true" />
            </Link>
          ) : null}
          <Link href={guest ? "/" : "/story"} className={back ? `${styles.logo} ${styles.logoBehindBack}` : styles.logo}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
            <img src="/email/smoki-logo.png" alt="Smoki" width={480} height={207} />
          </Link>
          <span className={styles.tagline}>{nav.tagline}</span>

          {guest ? null : (
            <nav className={styles.desktopNav} aria-label={nav.main}>
              {tabLinks(styles.navLink, styles.navLinkActive)}
            </nav>
          )}

          <div className={styles.actions}>
            {guest ? (
              <Link href="/login" className={styles.loginLink}>
                {nav.login}
              </Link>
            ) : (
              <>
                <Link
                  href="/news"
                  className={styles.iconButton}
                  aria-label={unread ? format(nav.newsUnread, { count: unread }) : nav.news}
                >
                  <Bell aria-hidden="true" />
                  {unread ? (
                    <span className={styles.badge} aria-hidden="true">
                      {unread}
                    </span>
                  ) : null}
                </Link>
                <Link href="/account" className={`${styles.iconButton} ${styles.account}`} aria-label={nav.account}>
                  <UserRound aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {guest ? null : <PendingInviteNotice />}
      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <p>SMOKI · {nav.tagline}</p>
        <p>{messages.home.campaign}</p>
      </footer>

      {guest ? null : (
        <nav className={styles.tabbar} aria-label={nav.main}>
          {tabLinks(styles.tab, styles.tabActive)}
        </nav>
      )}
    </div>
  );
}
