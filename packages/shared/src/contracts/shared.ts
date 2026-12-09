import { z } from "zod";

import { normalizeUsername, USERNAME_MAX_LENGTH } from "../domain/shared-moment.js";
import { lifePeriods } from "../domain/life-periods.js";
import { territories } from "../domain/scenes.js";
import { emailSchema } from "./auth.js";
import { filmDtoSchema } from "./films.js";

/** Trimmed, lowercased, without "@"; rules are checked with checkUsername (422 USERNAME_INVALID). */
export const usernameSchema = z.string().max(USERNAME_MAX_LENGTH + 5).transform(normalizeUsername);

export const usernameUpdateRequestSchema = z.object({ username: usernameSchema });
export type UsernameUpdateRequest = z.input<typeof usernameUpdateRequestSchema>;

/** Juče and Jednog dana need the age everyone has on the photo; Danas ignores it (everyone keeps their own age). */
export const createSharedMomentRequestSchema = z.object({
  period: z.enum(lifePeriods).default("TODAY"),
  sceneId: z.string().min(1).max(64),
  targetAge: z.number().int().min(0).max(120).optional()
});
export type CreateSharedMomentRequest = z.input<typeof createSharedMomentRequestSchema>;

/** Invite by email or by username (exactly one). */
export const inviteChannels = ["EMAIL", "USERNAME", "LINK"] as const;
export type InviteChannelName = (typeof inviteChannels)[number];

export const inviteFriendRequestSchema = z.union([
  z.object({ email: emailSchema }).strict(),
  z.object({ username: usernameSchema }).strict(),
  /** A one-time link the owner shares through Viber, WhatsApp, SMS… (decided 2026-12-07). */
  z.object({ link: z.literal(true) }).strict()
]);
export type InviteFriendRequest = z.input<typeof inviteFriendRequestSchema>;

/** `url` only for a link invite, shown once: the token is stored hashed and cannot be shown again. */
export const inviteFriendResponseSchema = z.object({ id: z.string(), url: z.string().nullable() });
export type InviteFriendResponse = z.infer<typeof inviteFriendResponseSchema>;

export const sharedMomentStatuses = ["WAITING", "PHOTO_PENDING", "PHOTO_READY", "FAILED"] as const;
export const inviteStatuses = ["PENDING", "ACCEPTED", "DECLINED", "CANCELED", "EXPIRED"] as const;
export type InviteStatus = (typeof inviteStatuses)[number];

export const sharedErrorCodes = [
  "USERNAME_INVALID",
  "USERNAME_TAKEN",
  "USERNAME_REQUIRED",
  "SHARED_LOCKED",
  "SHARED_EXISTS",
  "SHARED_NOT_FOUND",
  "SHARED_NEEDS_FRIEND",
  "FRIEND_LIMIT_REACHED",
  "INVITE_LIMIT_REACHED",
  "INVITE_SELF",
  "ALREADY_INVITED",
  "ALREADY_PARTICIPANT",
  "USER_NOT_FOUND",
  "INVITE_NOT_FOUND",
  "INVITE_EXPIRED",
  "INVITE_CLOSED",
  "INVITE_AGE_RULE",
  "INVITE_PERIOD_AGE",
  /** A username invite that the age rules do not allow (one answer, so it does not reveal a minor's age). */
  "INVITE_NOT_POSSIBLE",
  "INVITE_NEEDS_PHOTO",
  "INVITE_NEEDS_READY",
  /** An email invite answered from an account with another address (decided 2026-12-07). */
  "INVITE_OTHER_ADDRESS",
  /**
   * The person accepting an email or link invite cannot join (age rules or the scene): one answer for every reason, so
   * someone with a forwarded link does not learn that the group has a minor (decided 2026-12-09). The owner sees the
   * reason (INVITE_AGE_RULE or INVITE_PERIOD_AGE) next to the invite.
   */
  "INVITE_CANNOT_JOIN"
] as const;
export type SharedErrorCode = (typeof sharedErrorCodes)[number];

const sceneSchema = z.object({ id: z.string(), title: z.string(), territory: z.enum(territories) });

export const sharedParticipantSchema = z.object({
  /** For the owner: the friend's place on the photo, to remove them (decided 2026-12-07); null otherwise. */
  id: z.string().nullable(),
  /** Username, or null for accounts that have not chosen one. */
  name: z.string().nullable(),
  role: z.enum(["OWNER", "FRIEND"]),
  isMe: z.boolean()
});

export const sharedInviteSchema = z.object({
  id: z.string(),
  channel: z.enum(inviteChannels),
  /** "@username", a masked email such as "m*****@gmail.com", or "" for a link invite. */
  label: z.string(),
  status: z.enum(inviteStatuses),
  expiresAt: z.string(),
  /** Error code when the friend tried to accept but could not (e.g. INVITE_PERIOD_AGE). */
  problem: z.string().nullable()
});

export const sharedMomentDtoSchema = z.object({
  id: z.string(),
  isOwner: z.boolean(),
  owner: z.string().nullable(),
  scene: sceneSchema,
  period: z.enum(lifePeriods),
  /** Age everyone has on the photo; null for Danas, where everyone keeps their own age. */
  targetAge: z.number().nullable(),
  status: z.enum(sharedMomentStatuses),
  pending: z.boolean(),
  photoUrl: z.string().nullable(),
  error: z.string().nullable(),
  participants: z.array(sharedParticipantSchema),
  /** Only for the owner. */
  invites: z.array(sharedInviteSchema),
  slotsLeft: z.number(),
  generationsLeft: z.number(),
  /** Group film of the photo (phase 5); visible to everyone on the photo. */
  film: filmDtoSchema.nullable()
});
export type SharedMomentDto = z.infer<typeof sharedMomentDtoSchema>;

export const incomingInviteSchema = z.object({
  id: z.string(),
  from: z.string(),
  sceneTitle: z.string(),
  period: z.enum(lifePeriods),
  targetAge: z.number().nullable(),
  expiresAt: z.string()
});
export type IncomingInvite = z.infer<typeof incomingInviteSchema>;

export const sharedSectionSchema = z.object({
  unlocked: z.boolean(),
  username: z.string().nullable(),
  mine: sharedMomentDtoSchema.nullable(),
  joined: z.array(sharedMomentDtoSchema),
  incoming: z.array(incomingInviteSchema)
});
export type SharedSection = z.infer<typeof sharedSectionSchema>;

/** Public preview of an invite link (no sign-in needed). */
export const invitePreviewSchema = z.object({
  from: z.string(),
  sceneTitle: z.string(),
  period: z.enum(lifePeriods),
  targetAge: z.number().nullable(),
  status: z.enum(inviteStatuses),
  expiresAt: z.string(),
  channel: z.enum(inviteChannels),
  /** Masked address of an email invite ("m*****@gmail.com"), so the person knows which account to use. */
  sentTo: z.string().nullable()
});
export type InvitePreview = z.infer<typeof invitePreviewSchema>;
