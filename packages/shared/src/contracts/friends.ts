import { z } from "zod";

import { inviteChannels, inviteStatuses } from "./shared.js";

/**
 * A friend in "Moj krug prijatelja". `ready`: the friend can be chosen for a film (account, photo and the consent that
 * friends may make films with them); the list never says what is missing (it could reveal a minor waiting for a
 * parent).
 */
export const friendDtoSchema = z.object({
  userId: z.string(),
  /** "@username", or a masked email for accounts without a username. */
  name: z.string(),
  ready: z.boolean(),
  since: z.string()
});
export type FriendDto = z.infer<typeof friendDtoSchema>;

export const friendInviteDtoSchema = z.object({
  id: z.string(),
  channel: z.enum(inviteChannels),
  /** "@username", a masked email, or "" for a link invite. */
  label: z.string(),
  status: z.enum(inviteStatuses),
  expiresAt: z.string(),
  /** Why it could not be accepted (age rule); only the inviter sees it. */
  problem: z.string().nullable()
});
export type FriendInviteDto = z.infer<typeof friendInviteDtoSchema>;

/** An invite to this account (by username, or by its verified email). */
export const incomingFriendInviteSchema = z.object({ id: z.string(), from: z.string(), expiresAt: z.string() });
export type IncomingFriendInvite = z.infer<typeof incomingFriendInviteSchema>;

export const friendsResponseSchema = z.object({
  friends: z.array(friendDtoSchema),
  /** Sent invites that are open or were answered in the last days (newest first). */
  invites: z.array(friendInviteDtoSchema),
  incoming: z.array(incomingFriendInviteSchema),
  /** This account's consent that friends may make AI films with it (FRIENDS_AI). */
  filmsAllowed: z.boolean(),
  /** Places for new invites (friends and open invites count). */
  placesLeft: z.number(),
  invitesLeft: z.number()
});
export type FriendsResponse = z.infer<typeof friendsResponseSchema>;

/** Public preview of a friend invite link (no sign-in needed). */
export const friendInvitePreviewSchema = z.object({
  from: z.string(),
  status: z.enum(inviteStatuses),
  expiresAt: z.string(),
  channel: z.enum(inviteChannels),
  /** Masked address of an email invite, so the person knows which account to use. */
  sentTo: z.string().nullable()
});
export type FriendInvitePreview = z.infer<typeof friendInvitePreviewSchema>;

/** After accepting: the new friend, for the "Kreiraj film sa …" choice. */
export const friendAcceptResponseSchema = z.object({ friend: friendDtoSchema });
export type FriendAcceptResponse = z.infer<typeof friendAcceptResponseSchema>;

export const friendErrorCodes = [
  "ALREADY_FRIENDS",
  "NOT_FRIENDS",
  /** MAX_FRIENDS friends and open invites (for the inviter, or for the person accepting). */
  "FRIENDS_LIMIT_REACHED",
  "FRIEND_NOT_FOUND",
  /** A username invite the age rules do not allow (one answer: it does not say whose age or which rule). */
  "FRIEND_INVITE_NOT_POSSIBLE",
  /** The person accepting cannot connect (age rules); the inviter sees the reason next to the invite. */
  "FRIEND_NOT_POSSIBLE"
] as const;
export type FriendErrorCode = (typeof friendErrorCodes)[number];
