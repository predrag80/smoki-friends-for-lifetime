/**
 * Novosti (phase 7): what changed for the user, newest first, with real read state (the last time Novosti was
 * opened). Items come from the account's data; inspiration cards are campaign content.
 */
export const newsKinds = [
  "INVITE",
  "FRIEND_JOINED",
  "STORY_FILM",
  "SHARED_FILM",
  "MASTER_FILM",
  "INVITE_FRIEND",
  "INSPIRATION",
  /** "Krug prijatelja" (2026-12-09): an invite to connect, and an invite of mine that was accepted. */
  "FRIEND_INVITE",
  "FRIEND_CONNECTED",
  /** A friend started a film with me, and that film is ready (shown on my pages too). */
  "GROUP_FILM_STARTED",
  "GROUP_FILM_READY"
] as const;
export type NewsKind = (typeof newsKinds)[number];

/**
 * Campaign inspiration cards, shown from `from` (UTC date); the copy lives in the app's messages under the same id.
 * Until the client sends campaign content, two cards modeled on the V2 prototype.
 */
export const newsInspirations = [
  { id: "music-encore", from: "2026-12-01", href: "/story#novi-momenat" },
  { id: "gaming-piece", from: "2026-12-01", href: "/story#novi-momenat" }
] as const;
export type NewsInspirationId = (typeof newsInspirations)[number]["id"];

/** At most this many items are shown. */
export const NEWS_LIMIT = 30;
