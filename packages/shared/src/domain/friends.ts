/**
 * "Krug prijatelja" (client document "Odnos i uključivanje prijatelja", 2026-12-09): one accepted invite makes a
 * lasting, mutual friendship; the invite is about connecting accounts, never about one film.
 */

/** Friends plus open invites per account (open client question 2; our proposal). */
export const MAX_FRIENDS = 20;

/** One row per pair: the smaller user id first. */
export function friendPair(a: string, b: string): { userAId: string; userBId: string } {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

/** Places for new invites: friends and open invites both take one. */
export function friendPlacesLeft(friends: number, openInvites: number, max = MAX_FRIENDS): number {
  return Math.max(0, max - friends - openInvites);
}
