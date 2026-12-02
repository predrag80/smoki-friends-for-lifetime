/** Reminder emails (phase 7, agreed 2026-12-02): meaningful, rare and only with marketing consent. */
export type ReminderKind = "FIRST_STORY" | "NEW_MOMENT" | "INVITE_FRIEND";

/** At most this many reminders per user during the campaign. */
export const REMINDER_MAX = 3;
/** At least this long between two reminders, and since the user's last activity. */
export const REMINDER_GAP_MS = 7 * 24 * 60 * 60 * 1000;

/** The campaign runs from the start date to the end date included (UTC). */
export function isCampaignActive(now: Date, start: string, end: string): boolean {
  const from = new Date(`${start}T00:00:00Z`).getTime();
  const until = new Date(`${end}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000;
  return now.getTime() >= from && now.getTime() < until;
}

export type ReminderState = {
  now: Date;
  registeredAt: Date;
  sent: { kind: ReminderKind; sentAt: Date }[];
  /** Newest story, or null when the user has none. */
  lastStoryAt: Date | null;
  /** One story has all three frames. */
  hasCompleteStory: boolean;
  /** The user owns a shared moment or is on someone's shared photo. */
  onSharedPhoto: boolean;
};

/**
 * The reminder to send now, or null. Never to someone active in the last week, never twice within a week, at most
 * REMINDER_MAX in total. "Napravi priču" and "Pozovi prijatelja" are sent once each; "Novi momenat" may repeat.
 */
export function chooseReminder(state: ReminderState): ReminderKind | null {
  if (state.sent.length >= REMINDER_MAX) return null;
  const now = state.now.getTime();
  const lastSent = Math.max(0, ...state.sent.map((item) => item.sentAt.getTime()));
  if (now - lastSent < REMINDER_GAP_MS) return null;
  const lastActivity = (state.lastStoryAt ?? state.registeredAt).getTime();
  if (now - lastActivity < REMINDER_GAP_MS) return null;

  const already = (kind: ReminderKind) => state.sent.some((item) => item.kind === kind);
  if (!state.lastStoryAt) return already("FIRST_STORY") ? null : "FIRST_STORY";
  if (state.hasCompleteStory && !state.onSharedPhoto && !already("INVITE_FRIEND")) return "INVITE_FRIEND";
  return "NEW_MOMENT";
}
