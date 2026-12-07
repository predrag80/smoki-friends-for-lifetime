import {
  canShareMoment,
  defaultLocale,
  maskEmail,
  MAX_SHARED_FRIENDS,
  SHARED_GENERATIONS_PER_DAY,
  type AppLocale,
  type LifePeriod,
  type SharedMomentDto,
  type SharingPerson,
  type Territory
} from "@sffl/shared";

import { toFilmDto, type FilmRow } from "../films/service.js";
import { checkMomentChoice, type MomentChoiceError } from "../generation/rules.js";
import { mediaUrl } from "../story/service.js";

type Person = { id: string; username: string | null; email: string };

type Viewer = { id: string; email: string; emailVerifiedAt: Date | null };

/**
 * Invites addressed to this account: by account, or by its email once the address is verified (someone who registered
 * another person's address must not see or answer the invites sent to it).
 */
export function isAddressedTo(invite: { inviteeUserId: string | null; email: string | null }, viewer: Viewer): boolean {
  if (invite.inviteeUserId === viewer.id) return true;
  return viewer.emailVerifiedAt !== null && invite.email !== null && invite.email === viewer.email;
}

export type InviteLinkAnswer = "OK" | "INVITE_NOT_FOUND" | "INVITE_OTHER_ADDRESS" | "INVITE_NEEDS_READY";

/**
 * Who may answer an invite with its link (decided 2026-12-07): a username invite only that account; an email invite
 * only the account with that address, once verified (a forwarded email or copied link must not bring someone else onto
 * the photo); a link invite (Viber, WhatsApp, SMS…) anyone, the first who accepts. Closed invites are left to the
 * acceptance, which says closed or expired.
 */
export function inviteLinkAnswer(
  invite: { channel: "EMAIL" | "USERNAME" | "LINK"; status: string; email: string | null; inviteeUserId: string | null },
  viewer: Viewer
): InviteLinkAnswer {
  if (invite.inviteeUserId) return invite.inviteeUserId === viewer.id ? "OK" : "INVITE_NOT_FOUND";
  if (invite.status !== "PENDING" || invite.channel !== "EMAIL") return "OK";
  if (invite.email === null || invite.email !== viewer.email.trim().toLowerCase()) return "INVITE_OTHER_ADDRESS";
  return viewer.emailVerifiedAt ? "OK" : "INVITE_NEEDS_READY";
}

/** The same rule as a database filter. */
export function addressedToFilter(viewer: Viewer) {
  return { OR: [{ inviteeUserId: viewer.id }, ...(viewer.emailVerifiedAt ? [{ email: viewer.email }] : [])] };
}

export type SharedRow = {
  id: string;
  ownerId: string;
  period: LifePeriod;
  targetAge: number | null;
  status: SharedMomentDto["status"];
  photoAssetId: string | null;
  scene: { id: string; territory: Territory; translations: { locale: AppLocale; title: string }[] };
  owner: Person;
  participants: { id: string; user: Person }[];
  invites: {
    id: string;
    channel: "EMAIL" | "USERNAME" | "LINK";
    email: string | null;
    status: SharedMomentDto["invites"][number]["status"];
    expiresAt: Date;
    problem: string | null;
    invitee: { username: string | null } | null;
  }[];
  latestJob: { status: string; errorCode: string | null } | null;
  /** Photos the owner asked for in the rolling 24 h window. */
  manualJobs: number;
  /** Group film of the photo. */
  film: FilmRow | null;
};

/** Public name of a person: "@username", or a masked email for accounts without a username. */
export function displayName(person: { username: string | null; email: string }): string {
  return person.username ? `@${person.username}` : maskEmail(person.email);
}

export function sceneTitle(scene: SharedRow["scene"], locale: AppLocale): string {
  return (
    scene.translations.find((translation) => translation.locale === locale)?.title ??
    scene.translations.find((translation) => translation.locale === defaultLocale)?.title ??
    scene.id
  );
}

export function isOpenInvite(invite: { status: string; expiresAt: Date }, now: Date): boolean {
  return invite.status === "PENDING" && invite.expiresAt > now;
}

/** Free places for new invites: friends who joined and open invites both take a place. */
export function slotsLeft(friends: number, openInvites: number): number {
  return Math.max(0, MAX_SHARED_FRIENDS - friends - openInvites);
}

/**
 * The owner's choice for a new shared moment: an active scene of the period, and for Juče and Jednog dana the age
 * everyone will have (it must be possible for the owner and fit the scene). Danas keeps everyone's own age (null).
 */
export function checkSharedChoice(input: {
  period: LifePeriod;
  ownerAge: number;
  targetAge?: number;
  scene: { minAge: number; maxAge: number; isActive: boolean; period: LifePeriod | null } | null;
}): { targetAge: number | null } | { error: MomentChoiceError } {
  const { period, ownerAge, scene } = input;
  if (!scene || !scene.isActive || scene.period !== period) return { error: "SCENE_NOT_AVAILABLE" };
  const age = period === "TODAY" ? ownerAge : input.targetAge;
  if (age === undefined) return { error: "AGE_OUT_OF_PERIOD_RANGE" };
  const error = checkMomentChoice({ period, targetAge: age, currentAge: ownerAge, scene });
  if (error) return { error };
  return { targetAge: period === "TODAY" ? null : age };
}

/** A person may join when the age rule holds against everyone already in the photo. */
export function fitsGroup(candidate: SharingPerson, members: readonly SharingPerson[]): boolean {
  return members.every((member) => canShareMoment(candidate, member));
}

function sharedError(row: SharedRow, pending: boolean): string | null {
  if (pending) return null;
  const failed = row.latestJob?.status === "FAILED" || row.status === "FAILED";
  if (!failed) return null;
  return row.latestJob?.errorCode === "BLOCKED" ? "GENERATION_BLOCKED" : "GENERATION_FAILED";
}

export function toSharedMomentDto(
  row: SharedRow,
  options: { viewerId: string; apiUrl: string; appUrl?: string; locale: AppLocale; now?: Date }
): SharedMomentDto {
  const now = options.now ?? new Date();
  const isOwner = row.ownerId === options.viewerId;
  const pending = row.latestJob?.status === "QUEUED" || row.latestJob?.status === "IN_PROGRESS";
  const open = row.invites.filter((invite) => isOpenInvite(invite, now));

  return {
    id: row.id,
    isOwner,
    owner: displayName(row.owner),
    scene: { id: row.scene.id, title: sceneTitle(row.scene, options.locale), territory: row.scene.territory },
    period: row.period,
    targetAge: row.targetAge,
    status: row.status,
    pending,
    photoUrl: row.photoAssetId ? mediaUrl(options.apiUrl, row.photoAssetId) : null,
    error: sharedError(row, pending),
    participants: [
      { id: null, name: displayName(row.owner), role: "OWNER" as const, isMe: isOwner },
      ...row.participants.map(({ id, user }) => ({
        id: isOwner ? id : null,
        name: displayName(user),
        role: "FRIEND" as const,
        isMe: user.id === options.viewerId
      }))
    ],
    invites: isOwner
      ? row.invites
          .filter((invite) => invite.status === "PENDING")
          .map((invite) => ({
            id: invite.id,
            channel: invite.channel,
            label:
              invite.channel === "USERNAME" && invite.invitee?.username
                ? `@${invite.invitee.username}`
                : invite.email
                  ? maskEmail(invite.email)
                  : invite.channel === "LINK"
                    ? ""
                    : "—",
            status: invite.expiresAt > now ? ("PENDING" as const) : ("EXPIRED" as const),
            expiresAt: invite.expiresAt.toISOString(),
            problem: invite.problem
          }))
      : [],
    slotsLeft: isOwner ? slotsLeft(row.participants.length, open.length) : 0,
    generationsLeft: isOwner ? Math.max(0, SHARED_GENERATIONS_PER_DAY - row.manualJobs) : 0,
    film: row.film ? toFilmDto(row.film, { apiUrl: options.apiUrl, appUrl: options.appUrl ?? "" }) : null
  };
}
