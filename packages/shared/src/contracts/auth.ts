import { z } from "zod";

import { readinessSteps } from "../domain/account.js";
import { appLocales, marketCodes } from "../domain/markets.js";
import { PASSWORD_MAX_LENGTH } from "../domain/password.js";

export const consentTypes = ["TERMS", "PRIVACY", "PHOTO_PROCESSING", "MARKETING", "FRIENDS_AI"] as const;
export type ConsentType = (typeof consentTypes)[number];

/** Consents the user can change from their account (terms and privacy end with account deletion). */
export const userManagedConsentTypes = ["PHOTO_PROCESSING", "MARKETING", "FRIENDS_AI"] as const;

export const authProviders = ["GOOGLE"] as const;
export type AuthProvider = (typeof authProviders)[number];

/**
 * How a registration that is finished on /register/complete started: a Google sign-in, or a password reset link for
 * an address whose account was never verified (that account is closed and the mailbox owner registers afresh).
 */
export const signupMethods = ["GOOGLE", "EMAIL"] as const;
export type SignupMethod = (typeof signupMethods)[number];

/** Trims and lowercases before validating, so " Ana@Mail.com " is accepted as "ana@mail.com". */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export function isValidEmail(value: string): boolean {
  return emailSchema.safeParse(value).success;
}

/** Length bounds only; strength rules are checked with checkPasswordStrength (422 WEAK_PASSWORD). */
const passwordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);

/** Profile data collected at registration, for both email/password and Google sign-up. */
export const profileFieldsSchema = z.object({
  /** Public name used for inviting friends; validated with checkUsername (422 USERNAME_INVALID). */
  username: z.string().max(40).transform((value) => value.trim().replace(/^@+/, "").toLowerCase()),
  birthMonth: z.number().int().min(1).max(12),
  birthYear: z.number().int().min(1900).max(2100),
  market: z.enum(marketCodes),
  locale: z.enum(appLocales),
  acceptTerms: z.literal(true),
  acceptPrivacy: z.literal(true),
  marketingOptIn: z.boolean().default(false),
  /** Photo processing consent given with the photo at registration; ignored when a guardian has to consent first. */
  photoConsent: z.boolean().default(false),
  guardianEmail: emailSchema.optional()
});

/** Single-use link tokens (invites, emails): URL-safe base64. */
export const linkTokenPattern = /^[A-Za-z0-9_-]{20,200}$/;

export const registerRequestSchema = profileFieldsSchema.extend({
  email: emailSchema,
  password: passwordSchema,
  /** The invite the person came from; the verification link leads back to it (decided 2026-12-07). */
  inviteToken: z.string().regex(linkTokenPattern).optional()
});
export type RegisterRequest = z.input<typeof registerRequestSchema>;

export const completeOAuthSignupRequestSchema = profileFieldsSchema.extend({
  token: z.string().min(20).max(200)
});
export type CompleteOAuthSignupRequest = z.input<typeof completeOAuthSignupRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200)
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

export const tokenRequestSchema = z.object({ token: z.string().min(20).max(200) });

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });
export type ForgotPasswordRequest = z.input<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = tokenRequestSchema.extend({ password: passwordSchema });
export type ResetPasswordRequest = z.input<typeof resetPasswordRequestSchema>;

/** The guardian declares being the parent or legal guardian and gives their birth year (must be an adult). */
export const guardianConfirmRequestSchema = tokenRequestSchema.extend({
  accept: z.literal(true),
  guardianBirthYear: z.number().int().min(1900).max(2100)
});
export type GuardianConfirmRequest = z.input<typeof guardianConfirmRequestSchema>;

/** "Nisam ja": a young child's account is closed; a teenager's parent link is removed. */
export type GuardianRevokeResponse = { status: "REVOKED"; purpose: "CONSENT" | "PARENT_LINK" };

export const guardianResendRequestSchema = z.object({ guardianEmail: emailSchema.optional() });

/** Teenagers above the consent age may name a parent, so they can share photos with them. */
export const parentLinkRequestSchema = z.object({ parentEmail: emailSchema });
export type ParentLinkRequest = z.input<typeof parentLinkRequestSchema>;

export const consentUpdateRequestSchema = z.object({
  type: z.enum(userManagedConsentTypes),
  granted: z.boolean()
});

export const guardianStatuses = ["NOT_REQUIRED", "PENDING", "CONFIRMED"] as const;
export type GuardianStatus = (typeof guardianStatuses)[number];

export const meResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    username: z.string().nullable(),
    birthMonth: z.number(),
    birthYear: z.number(),
    age: z.number(),
    market: z.enum(marketCodes),
    locale: z.enum(appLocales),
    emailVerified: z.boolean(),
    hasPassword: z.boolean(),
    providers: z.array(z.enum(authProviders))
  }),
  consents: z.object({
    TERMS: z.boolean(),
    PRIVACY: z.boolean(),
    PHOTO_PROCESSING: z.boolean(),
    MARKETING: z.boolean(),
    FRIENDS_AI: z.boolean()
  }),
  guardian: z.object({
    status: z.enum(guardianStatuses),
    /** Masked guardian email, e.g. "m*****@gmail.com". */
    email: z.string().nullable()
  }),
  /**
   * Optional parent for shared photos (minors above the consent age). `available` is false for everyone else;
   * minors below the consent age already have their guardian from the required consent.
   */
  parentLink: z.object({
    available: z.boolean(),
    status: z.enum(["NONE", "PENDING", "CONFIRMED"]),
    email: z.string().nullable()
  }),
  readiness: z.object({
    canCreate: z.boolean(),
    canUploadPhoto: z.boolean(),
    missing: z.array(z.enum(readinessSteps))
  })
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** Signed in with the new password, or (never-verified account) a token to finish the registration afresh. */
export type ResetPasswordResponse = MeResponse | { completeSignupToken: string };

export const authConfigResponseSchema = z.object({
  google: z.object({ enabled: z.boolean(), startUrl: z.string().nullable() })
});
export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>;

export const oauthSignupInfoResponseSchema = z.object({ email: z.string(), provider: z.enum(signupMethods) });
export type OAuthSignupInfoResponse = z.infer<typeof oauthSignupInfoResponseSchema>;

export const guardianLookupResponseSchema = z.object({
  childEmail: z.string(),
  /** CONSENT: required consent for a young child; PARENT_LINK: a teenager names their parent for shared photos. */
  purpose: z.enum(["CONSENT", "PARENT_LINK"]),
  status: z.enum(["PENDING", "CONFIRMED"]),
  expired: z.boolean(),
  /** "Nisam roditelj" is offered (GUARDIAN_REVOKE_DAYS after the last email to the guardian). */
  canRevoke: z.boolean()
});
export type GuardianLookupResponse = z.infer<typeof guardianLookupResponseSchema>;

/** Stable error codes returned as `{ error: <code> }` by auth endpoints. */
export const authErrorCodes = [
  "INVALID_BODY",
  "INVALID_BIRTH_DATE",
  "WEAK_PASSWORD",
  "UNDER_MIN_AGE",
  "GUARDIAN_EMAIL_REQUIRED",
  "GUARDIAN_EMAIL_SAME_AS_USER",
  "PARENT_LINK_NOT_AVAILABLE",
  "EMAIL_TAKEN",
  "INVALID_CREDENTIALS",
  "GUARDIAN_NOT_ADULT",
  "GUARDIAN_EMAIL_NOT_ALLOWED",
  "GUARDIAN_LIMIT_REACHED",
  "EMAIL_NOT_FOUND",
  "RESET_EMAIL_LIMIT",
  "EMAIL_NOT_SENT",
  "UNAUTHENTICATED",
  "INVALID_TOKEN",
  "TOKEN_EXPIRED",
  /** "Nisam roditelj" after GUARDIAN_REVOKE_DAYS: the guardian contacts support instead. */
  "REVOKE_EXPIRED",
  "ALREADY_VERIFIED",
  "GUARDIAN_NOT_REQUIRED",
  "GUARDIAN_ALREADY_CONFIRMED",
  "MARKETING_NOT_ALLOWED",
  "GOOGLE_NOT_CONFIGURED"
] as const;
export type AuthErrorCode = (typeof authErrorCodes)[number];
