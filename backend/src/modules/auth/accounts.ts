import { maskEmail, type AppLocale, type AuthProvider, type MarketCode } from "@sffl/shared";
import { Prisma, type AuthToken, type AuthTokenPurpose } from "@prisma/client";

import { getEnv } from "../../config/env.js";
import { generateToken, hashToken } from "../../lib/crypto.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import {
  guardianConsentMessage,
  parentLinkMessage,
  passwordChangedMessage,
  passwordResetMessage,
  verifyEmailMessage
} from "./emails.js";
import { unverifiedCutoff } from "./registration.js";
import type { RequestMeta } from "./session.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

const DAY_MS = 24 * 60 * 60 * 1000;

export class EmailTakenError extends Error {
  constructor() {
    super("EMAIL_TAKEN");
  }
}

export class UsernameTakenError extends Error {
  constructor() {
    super("USERNAME_TAKEN");
  }
}

export async function isUsernameUsed(username: string, exceptUserId?: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  return Boolean(user && user.id !== exceptUserId);
}

/** True when a unique-constraint error (P2002) is about the username column. */
export function isUsernameConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target) ? target.includes("username") : String(target ?? "").includes("username");
}

export type NewAccountInput = {
  email: string;
  username: string;
  passwordHash: string | null;
  emailVerified: boolean;
  birthMonth: number;
  birthYear: number;
  market: MarketCode;
  locale: AppLocale;
  marketing: boolean;
  /** Photo processing consent given with the photo at registration. */
  photoConsent: boolean;
  guardianEmail: string | null;
  oauth?: { provider: AuthProvider; providerAccountId: string };
  meta: RequestMeta;
};

/** Creates the user with terms/privacy (and optional marketing) consents and a pending guardian consent. */
export async function createAccount(input: NewAccountInput): Promise<{ userId: string; guardianToken: string | null }> {
  const env = getEnv();
  const guardianToken = input.guardianEmail ? generateToken() : null;
  const consentMeta = { ipAddress: input.meta.ipAddress, userAgent: input.meta.userAgent };

  try {
    const user = await prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        passwordHash: input.passwordHash,
        emailVerifiedAt: input.emailVerified ? new Date() : null,
        birthMonth: input.birthMonth,
        birthYear: input.birthYear,
        market: input.market,
        locale: input.locale,
        consents: {
          create: [
            { type: "TERMS", version: env.LEGAL_TERMS_VERSION, ...consentMeta },
            { type: "PRIVACY", version: env.LEGAL_PRIVACY_VERSION, ...consentMeta },
            ...(input.marketing
              ? [{ type: "MARKETING" as const, version: env.LEGAL_MARKETING_VERSION, ...consentMeta }]
              : []),
            ...(input.photoConsent
              ? [{ type: "PHOTO_PROCESSING" as const, version: env.LEGAL_PHOTO_PROCESSING_VERSION, ...consentMeta }]
              : [])
          ]
        },
        oauthAccounts: input.oauth ? { create: input.oauth } : undefined,
        guardianConsent:
          input.guardianEmail && guardianToken
            ? {
                create: {
                  guardianEmail: input.guardianEmail,
                  tokenHash: hashToken(guardianToken),
                  expiresAt: new Date(Date.now() + env.GUARDIAN_CONSENT_TTL_DAYS * DAY_MS)
                }
              }
            : undefined
      },
      select: { id: true }
    });
    void recordStat("user.registered", { dimension: input.market });
    if (input.emailVerified) void recordStat("user.verified");
    return { userId: user.id, guardianToken };
  } catch (error) {
    if (isUsernameConflict(error)) throw new UsernameTakenError();
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new EmailTakenError();
    }
    throw error;
  }
}

/**
 * Closes an account: personal data is removed or anonymised at once and every session ends; the worker purges the
 * files and the row later (deletedAt).
 */
export async function deleteAccount(userId: string, now = new Date()): Promise<void> {
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { userId } }),
    prisma.authToken.deleteMany({ where: { userId } }),
    prisma.oAuthAccount.deleteMany({ where: { userId } }),
    prisma.guardianConsent.deleteMany({ where: { userId } }),
    prisma.consent.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
    prisma.user.update({
      where: { id: userId },
      data: {
        email: `deleted-${userId}@deleted.invalid`,
        // Frees the username right away (the row itself is purged later by the worker).
        username: null,
        passwordHash: null,
        emailVerifiedAt: null,
        deletedAt: now
      }
    })
  ]);
}

/**
 * Closes the never-verified account with this address, if there is one. Called once someone proves they own the
 * mailbox (Google sign-in, password reset link): whoever opened that account may not have the mailbox, so its
 * profile, consents and sessions are not kept.
 */
export async function closeUnverifiedAccount(email: string): Promise<boolean> {
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null, emailVerifiedAt: null },
    select: { id: true }
  });
  if (!user) return false;
  await deleteAccount(user.id);
  return true;
}

/** Worker: closes accounts not verified within UNVERIFIED_ACCOUNT_DAYS of registration; the purge removes them. */
export async function closeExpiredUnverifiedAccounts(now = new Date(), batchSize = 100): Promise<number> {
  const cutoff = unverifiedCutoff(now, getEnv().UNVERIFIED_ACCOUNT_DAYS);
  if (!cutoff) return 0;
  const users = await prisma.user.findMany({
    where: { emailVerifiedAt: null, deletedAt: null, createdAt: { lt: cutoff } },
    select: { id: true },
    take: batchSize
  });
  for (const user of users) await deleteAccount(user.id, now);
  return users.length;
}

/** Worker: spent and expired single-use tokens (and what they carry) are kept a week for clear messages, then removed. */
export async function deleteOldAuthTokens(now = new Date()): Promise<number> {
  const result = await prisma.authToken.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * DAY_MS) } } });
  return result.count;
}

export async function issueAuthToken(
  purpose: AuthTokenPurpose,
  options: { userId?: string; payload?: Prisma.InputJsonValue; ttlMs: number }
): Promise<string> {
  const token = generateToken();
  await prisma.authToken.create({
    data: {
      purpose,
      tokenHash: hashToken(token),
      userId: options.userId,
      payload: options.payload,
      expiresAt: new Date(Date.now() + options.ttlMs)
    }
  });
  return token;
}

export type TokenLookup = { status: "valid"; token: AuthToken } | { status: "invalid" | "expired" | "used"; token?: AuthToken };

export async function findAuthToken(purpose: AuthTokenPurpose, rawToken: string): Promise<TokenLookup> {
  const token = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!token || token.purpose !== purpose) return { status: "invalid" };
  if (token.usedAt) return { status: "used", token };
  if (token.expiresAt.getTime() <= Date.now()) return { status: "expired", token };
  return { status: "valid", token };
}

/** Marks a token as used exactly once; returns false if another request used it first. */
export async function consumeAuthToken(tokenId: string): Promise<boolean> {
  const result = await prisma.authToken.updateMany({
    where: { id: tokenId, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() }
  });
  return result.count === 1;
}

/** The verification link; with an open invite it leads back to that invite once the address is verified. */
export function verificationLink(appUrl: string, token: string, inviteToken?: string | null): string {
  const invite = inviteToken ? `&invite=${encodeURIComponent(inviteToken)}` : "";
  return `${appUrl}/verify-email?token=${encodeURIComponent(token)}${invite}`;
}

/** An invite token that may go into the verification link: only an open invite, never arbitrary text. */
export async function openInviteToken(inviteToken: string | undefined): Promise<string | null> {
  if (!inviteToken) return null;
  const tokenHash = hashToken(inviteToken);
  // A friend invite, or (until the old shared moment is removed) an invite to a shared photo.
  const invite =
    (await prisma.friendInvite.findUnique({ where: { tokenHash }, select: { status: true, expiresAt: true } })) ??
    (await prisma.sharedInvite.findUnique({ where: { tokenHash }, select: { status: true, expiresAt: true } }));
  return invite?.status === "PENDING" && invite.expiresAt > new Date() ? inviteToken : null;
}

export async function sendVerificationEmail(
  user: { id: string; email: string; locale: AppLocale },
  logger: Logger,
  inviteToken?: string | null
): Promise<void> {
  const env = getEnv();
  await prisma.authToken.updateMany({
    where: { userId: user.id, purpose: "EMAIL_VERIFICATION", usedAt: null },
    data: { usedAt: new Date() }
  });
  const token = await issueAuthToken("EMAIL_VERIFICATION", {
    userId: user.id,
    ttlMs: env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000
  });
  const link = verificationLink(env.APP_URL, token, inviteToken);
  await sendMail(verifyEmailMessage(user.locale, user.email, link, env.UNVERIFIED_ACCOUNT_DAYS), logger);
}

/** Invalidates earlier reset links and emails a new one; false when the email could not be sent. */
export async function sendPasswordResetEmail(
  user: { id: string; email: string; locale: AppLocale },
  logger: Logger
): Promise<boolean> {
  const env = getEnv();
  await prisma.authToken.updateMany({
    where: { userId: user.id, purpose: "PASSWORD_RESET", usedAt: null },
    data: { usedAt: new Date() }
  });
  const token = await issueAuthToken("PASSWORD_RESET", {
    userId: user.id,
    ttlMs: env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000
  });
  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  return sendMail(passwordResetMessage(user.locale, user.email, link, env.PASSWORD_RESET_TTL_MINUTES), logger);
}

export async function sendPasswordChangedEmail(
  user: { email: string; locale: AppLocale },
  logger: Logger
): Promise<void> {
  await sendMail(passwordChangedMessage(user.locale, user.email, `${getEnv().APP_URL}/login`), logger);
}

export async function sendGuardianEmail(
  input: { guardianEmail: string; childEmail: string; locale: AppLocale; token: string },
  logger: Logger
): Promise<void> {
  const link = `${getEnv().APP_URL}/guardian-consent?token=${encodeURIComponent(input.token)}`;
  await sendMail(
    guardianConsentMessage(input.locale, input.guardianEmail, link, maskEmail(input.childEmail)),
    logger
  );
}

/**
 * A teenager above the consent age names a parent (optional, for shared photos). Any earlier link is replaced and
 * must be confirmed again by the parent.
 */
export async function linkParent(userId: string, parentEmail: string): Promise<string> {
  const token = generateToken();
  const data = {
    guardianEmail: parentEmail,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + getEnv().GUARDIAN_CONSENT_TTL_DAYS * DAY_MS),
    sentAt: new Date(),
    confirmedAt: null,
    confirmedIp: null,
    confirmedUserAgent: null
  };
  await prisma.guardianConsent.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return token;
}

export async function sendParentLinkEmail(
  input: { parentEmail: string; child: string; locale: AppLocale; token: string },
  logger: Logger
): Promise<void> {
  const link = `${getEnv().APP_URL}/guardian-consent?token=${encodeURIComponent(input.token)}`;
  await sendMail(parentLinkMessage(input.locale, input.parentEmail, link, input.child), logger);
}

/** New link for the guardian (optionally to a corrected address); the old link stops working. */
export async function rotateGuardianToken(userId: string, guardianEmail?: string): Promise<{ token: string; guardianEmail: string }> {
  const token = generateToken();
  const updated = await prisma.guardianConsent.update({
    where: { userId },
    data: {
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + getEnv().GUARDIAN_CONSENT_TTL_DAYS * DAY_MS),
      sentAt: new Date(),
      ...(guardianEmail ? { guardianEmail } : {})
    },
    select: { guardianEmail: true }
  });
  return { token, guardianEmail: updated.guardianEmail };
}
