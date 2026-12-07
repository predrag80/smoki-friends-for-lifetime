import {
  checkPasswordStrength,
  completeOAuthSignupRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  tokenRequestSchema
} from "@sffl/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { getEnv, getOAuthBaseUrl, isGoogleConfigured } from "../../config/env.js";
import { generateToken, hashPassword, pkceChallenge, verifyDecoyPassword, verifyPassword } from "../../lib/crypto.js";
import { prisma } from "../../lib/prisma.js";
import { recordStat } from "../../lib/stats.js";
import { isLimitReached, limits, resetLimit, takeLimit } from "../../lib/throttle.js";
import {
  closeUnverifiedAccount,
  consumeAuthToken,
  openInviteToken,
  createAccount,
  deleteAccount,
  EmailTakenError,
  UsernameTakenError,
  isUsernameUsed,
  findAuthToken,
  issueAuthToken,
  sendGuardianEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail
} from "./accounts.js";
import { buildGoogleAuthUrl, exchangeGoogleCode } from "./google.js";
import { loadMe } from "./load-me.js";
import { evaluateRegistration, googleSignInFor, signupPayloadSchema, type SignupPayload } from "./registration.js";
import { getUserId, requireUser } from "./require-user.js";
import {
  clearSessionCookie,
  getRequestMeta,
  readSessionToken,
  revokeAllSessions,
  revokeSession,
  startSession
} from "./session.js";

/** Stricter limit for endpoints that could be used to guess passwords or spam emails. */
const strictRateLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

const OAUTH_COOKIE = "sffl_oauth";
const OAUTH_COOKIE_PATH = "/auth/google";
const LOGIN_TICKET_TTL_MS = 60 * 1000;

function invalidBody(reply: FastifyReply, issues: unknown) {
  return reply.code(400).send({ error: "INVALID_BODY", issues });
}

function googleRedirectUri(): string {
  return `${getOAuthBaseUrl(getEnv())}/auth/google/callback`;
}

export async function authRoutes(app: FastifyInstance) {
  app.get("/auth/config", async () => {
    const env = getEnv();
    const enabled = isGoogleConfigured(env);
    return { google: { enabled, startUrl: enabled ? `${getOAuthBaseUrl(env)}/auth/google/start` : null } };
  });

  // ---------------------------------------------------------------------------
  // Email + password
  // ---------------------------------------------------------------------------

  app.post("/auth/register", { config: strictRateLimit }, async (request, reply) => {
    const parsed = registerRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    const body = parsed.data;
    // "Email taken" tells whether an address has an account; after a few such answers the IP waits (no list checks).
    const takenAnswers = limits.registrationTaken(request.ip);
    if (await isLimitReached(takenAnswers)) return reply.code(429).send({ error: "RATE_LIMITED" });
    const emailTaken = async () => {
      await takeLimit(takenAnswers);
      return reply.code(409).send({ error: "EMAIL_TAKEN" });
    };

    if (checkPasswordStrength(body.password, body.email)) return reply.code(422).send({ error: "WEAK_PASSWORD" });

    const decision = evaluateRegistration(body);
    if (!decision.ok) return reply.code(422).send({ error: decision.error });

    const existing = await prisma.user.findUnique({ where: { email: body.email }, select: { id: true } });
    if (existing) return emailTaken();
    if (await isUsernameUsed(body.username)) return reply.code(409).send({ error: "USERNAME_TAKEN" });

    const meta = getRequestMeta(request);
    let account: Awaited<ReturnType<typeof createAccount>>;
    try {
      account = await createAccount({
        email: body.email,
        username: body.username,
        passwordHash: await hashPassword(body.password),
        emailVerified: false,
        birthMonth: body.birthMonth,
        birthYear: body.birthYear,
        market: body.market,
        locale: body.locale,
        marketing: decision.marketing,
        photoConsent: decision.photoConsent,
        guardianEmail: decision.guardianEmail,
        meta
      });
    } catch (error) {
      if (error instanceof EmailTakenError) return emailTaken();
      if (error instanceof UsernameTakenError) return reply.code(409).send({ error: "USERNAME_TAKEN" });
      throw error;
    }

    // Per-address limits: registering, deleting and registering again must not flood someone's inbox. Over the limit
    // the account is still made; the user can ask for the email again later.
    if (await takeLimit(limits.verificationEmails(body.email))) {
      await sendVerificationEmail(
        { id: account.userId, email: body.email, locale: body.locale },
        request.log,
        await openInviteToken(body.inviteToken)
      );
    }
    if (decision.guardianEmail && account.guardianToken && (await takeLimit(limits.guardianEmails(decision.guardianEmail)))) {
      await sendGuardianEmail(
        { guardianEmail: decision.guardianEmail, childEmail: body.email, locale: body.locale, token: account.guardianToken },
        request.log
      );
    }

    await startSession(reply, account.userId, meta);
    return reply.code(201).send(await loadMe(account.userId));
  });

  app.post("/auth/login", { config: strictRateLimit }, async (request, reply) => {
    const parsed = loginRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    // Failed attempts are limited per address too (the route limit is per IP), whether or not the account exists.
    const failures = limits.loginFailures(parsed.data.email);
    if (await isLimitReached(failures)) return reply.code(429).send({ error: "RATE_LIMITED" });

    const user = await prisma.user.findFirst({
      where: { email: parsed.data.email, deletedAt: null },
      select: { id: true, passwordHash: true }
    });
    const valid = user?.passwordHash
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : await verifyDecoyPassword(parsed.data.password);

    if (!user || !valid) {
      await takeLimit(failures);
      return reply.code(401).send({ error: "INVALID_CREDENTIALS" });
    }
    await resetLimit(failures);

    await startSession(reply, user.id, getRequestMeta(request));
    return reply.send(await loadMe(user.id));
  });

  app.post("/auth/logout", async (request, reply) => {
    const token = readSessionToken(request);
    if (token) await revokeSession(token);
    clearSessionCookie(reply);
    return reply.code(204).send();
  });

  app.get("/auth/me", { preHandler: requireUser }, async (request) => loadMe(getUserId(request)));

  // ---------------------------------------------------------------------------
  // Password reset
  // ---------------------------------------------------------------------------

  /**
   * Says whether the address has an account (registration already does), so the person knows at once whether to
   * look in the inbox or register; lookups are limited per IP so a list of addresses cannot be checked.
   */
  app.post(
    "/auth/password/forgot",
    { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } },
    async (request, reply) => {
      const parsed = forgotPasswordRequestSchema.safeParse(request.body);
      if (!parsed.success) return invalidBody(reply, parsed.error.issues);

      if (!(await takeLimit(limits.resetLookups(request.ip)))) return reply.code(429).send({ error: "RATE_LIMITED" });
      const user = await prisma.user.findFirst({
        where: { email: parsed.data.email, deletedAt: null },
        select: { id: true, email: true, locale: true }
      });
      if (!user) return reply.code(404).send({ error: "EMAIL_NOT_FOUND" });
      if (!(await takeLimit(limits.passwordResetEmails(user.email)))) {
        return reply.code(429).send({ error: "RESET_EMAIL_LIMIT" });
      }
      if (!(await sendPasswordResetEmail(user, request.log))) return reply.code(503).send({ error: "EMAIL_NOT_SENT" });

      return reply.code(202).send({ sent: true });
    }
  );

  app.post("/auth/password/reset", { config: strictRateLimit }, async (request, reply) => {
    const parsed = resetPasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    const lookup = await findAuthToken("PASSWORD_RESET", parsed.data.token);
    if (lookup.status === "expired") return reply.code(410).send({ error: "TOKEN_EXPIRED" });
    if (lookup.status !== "valid" || !lookup.token.userId) return reply.code(400).send({ error: "INVALID_TOKEN" });

    const user = await prisma.user.findFirst({
      where: { id: lookup.token.userId, deletedAt: null },
      select: { id: true, email: true, locale: true, emailVerifiedAt: true }
    });
    if (!user) return reply.code(400).send({ error: "INVALID_TOKEN" });
    if (checkPasswordStrength(parsed.data.password, user.email)) return reply.code(422).send({ error: "WEAK_PASSWORD" });
    if (!(await consumeAuthToken(lookup.token.id))) return reply.code(400).send({ error: "INVALID_TOKEN" });

    if (!user.emailVerifiedAt) {
      // The link proved access to the mailbox, but the account was never verified, so whoever opened it may not have
      // the mailbox: it is closed (with its profile, consents and sessions) and the owner registers afresh, keeping
      // the new password and an address that counts as verified.
      await deleteAccount(user.id);
      const payload: SignupPayload = {
        provider: "EMAIL",
        email: user.email,
        passwordHash: await hashPassword(parsed.data.password)
      };
      const completeSignupToken = await issueAuthToken("OAUTH_SIGNUP", {
        payload,
        ttlMs: getEnv().OAUTH_SIGNUP_TTL_MINUTES * 60 * 1000
      });
      request.log.info("Unverified account closed for a password reset");
      return reply.send({ completeSignupToken });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(parsed.data.password) }
    });
    await revokeAllSessions(user.id);
    await sendPasswordChangedEmail(user, request.log);

    await startSession(reply, user.id, getRequestMeta(request));
    return reply.send(await loadMe(user.id));
  });

  // ---------------------------------------------------------------------------
  // Email verification
  // ---------------------------------------------------------------------------

  app.post("/auth/verify-email", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    const lookup = await findAuthToken("EMAIL_VERIFICATION", parsed.data.token);

    if (lookup.status === "used" && lookup.token?.userId) {
      // Opening the same link twice is fine once the address is verified.
      const user = await prisma.user.findUnique({ where: { id: lookup.token.userId }, select: { emailVerifiedAt: true } });
      if (user?.emailVerifiedAt) return reply.send({ verified: true });
    }
    if (lookup.status === "expired") return reply.code(410).send({ error: "TOKEN_EXPIRED" });
    if (lookup.status !== "valid" || !lookup.token.userId) return reply.code(400).send({ error: "INVALID_TOKEN" });

    if (!(await consumeAuthToken(lookup.token.id))) return reply.code(400).send({ error: "INVALID_TOKEN" });
    await prisma.user.update({ where: { id: lookup.token.userId }, data: { emailVerifiedAt: new Date() } });
    void recordStat("user.verified");
    return reply.send({ verified: true });
  });

  app.post(
    "/auth/verify-email/resend",
    { preHandler: requireUser, config: { rateLimit: { max: 3, timeWindow: "10 minutes" } } },
    async (request, reply) => {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: getUserId(request) },
        select: { id: true, email: true, locale: true, emailVerifiedAt: true }
      });
      if (user.emailVerifiedAt) return reply.code(409).send({ error: "ALREADY_VERIFIED" });
      // Checked before a new link replaces the one already sent.
      if (!(await takeLimit(limits.verificationEmails(user.email)))) return reply.code(429).send({ error: "RATE_LIMITED" });

      await sendVerificationEmail(user, request.log);
      return reply.code(202).send({ sent: true });
    }
  );

  // ---------------------------------------------------------------------------
  // Google sign-in
  // ---------------------------------------------------------------------------

  app.get("/auth/google/start", async (_request, reply) => {
    const env = getEnv();
    if (!isGoogleConfigured(env) || !env.GOOGLE_OAUTH_CLIENT_ID) {
      return reply.code(404).send({ error: "GOOGLE_NOT_CONFIGURED" });
    }

    const state = generateToken(16);
    const codeVerifier = generateToken(32);
    reply.setCookie(OAUTH_COOKIE, `${state}.${codeVerifier}`, {
      httpOnly: true,
      secure: env.SESSION_COOKIE_SECURE,
      sameSite: "lax",
      path: OAUTH_COOKIE_PATH,
      maxAge: 10 * 60
    });

    return reply.redirect(
      buildGoogleAuthUrl({
        clientId: env.GOOGLE_OAUTH_CLIENT_ID,
        redirectUri: googleRedirectUri(),
        state,
        codeChallenge: pkceChallenge(codeVerifier)
      })
    );
  });

  app.get("/auth/google/callback", async (request: FastifyRequest, reply) => {
    const env = getEnv();
    const failure = () => reply.redirect(`${env.APP_URL}/login?error=google`);
    const query = request.query as { code?: string; state?: string; error?: string };
    const [expectedState, codeVerifier] = (request.cookies[OAUTH_COOKIE] ?? "").split(".");
    reply.clearCookie(OAUTH_COOKIE, { path: OAUTH_COOKIE_PATH });

    if (
      query.error ||
      !query.code ||
      !query.state ||
      !expectedState ||
      !codeVerifier ||
      query.state !== expectedState ||
      !env.GOOGLE_OAUTH_CLIENT_ID ||
      !env.GOOGLE_OAUTH_CLIENT_SECRET
    ) {
      return failure();
    }

    let profile: Awaited<ReturnType<typeof exchangeGoogleCode>>;
    try {
      profile = await exchangeGoogleCode({
        clientId: env.GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
        redirectUri: googleRedirectUri(),
        code: query.code,
        codeVerifier
      });
    } catch (error) {
      request.log.warn({ err: error }, "Google sign-in failed");
      return failure();
    }

    if (!profile.emailVerified) return failure();

    const linked = await prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider: "GOOGLE", providerAccountId: profile.sub } },
      select: { user: { select: { id: true, deletedAt: true } } }
    });

    let userId = linked && !linked.user.deletedAt ? linked.user.id : null;

    if (!userId) {
      const byEmail = await prisma.user.findFirst({
        where: { email: profile.email, deletedAt: null },
        select: { id: true, emailVerifiedAt: true }
      });

      const decision = googleSignInFor(byEmail);
      if (byEmail && decision === "LINK") {
        await prisma.oAuthAccount.create({ data: { userId: byEmail.id, provider: "GOOGLE", providerAccountId: profile.sub } });
        userId = byEmail.id;
      } else if (byEmail && decision === "REPLACE") {
        // Never verified, so possibly registered by someone else: closed (their sessions end at once), and the Google
        // user registers with this address below.
        await deleteAccount(byEmail.id);
        request.log.info("Unverified account closed for a Google sign-in with the same address");
      }
    }

    if (userId) {
      const ticket = await issueAuthToken("LOGIN_TICKET", { userId, ttlMs: LOGIN_TICKET_TTL_MS });
      return reply.redirect(`${env.API_URL}/auth/ticket?t=${encodeURIComponent(ticket)}`);
    }

    const signupToken = await issueAuthToken("OAUTH_SIGNUP", {
      payload: { provider: "GOOGLE", providerAccountId: profile.sub, email: profile.email },
      ttlMs: env.OAUTH_SIGNUP_TTL_MINUTES * 60 * 1000
    });
    return reply.redirect(`${env.APP_URL}/register/complete?t=${encodeURIComponent(signupToken)}`);
  });

  /** Turns a login ticket into a session cookie on the API domain, then returns to the app. */
  app.get("/auth/ticket", async (request, reply) => {
    const env = getEnv();
    const ticket = (request.query as { t?: string }).t ?? "";
    const lookup = await findAuthToken("LOGIN_TICKET", ticket);

    if (lookup.status !== "valid" || !lookup.token.userId || !(await consumeAuthToken(lookup.token.id))) {
      return reply.redirect(`${env.APP_URL}/login?error=google`);
    }

    await startSession(reply, lookup.token.userId, getRequestMeta(request));
    // The story page sends accounts that are not ready yet to /account.
    return reply.redirect(`${env.APP_URL}/story`);
  });

  // The registration form on /register/complete; besides Google it also finishes the registration after a password
  // reset of a never-verified account (signup token with provider EMAIL).
  app.post("/auth/google/signup-info", { config: strictRateLimit }, async (request, reply) => {
    const parsed = tokenRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    const lookup = await findAuthToken("OAUTH_SIGNUP", parsed.data.token);
    if (lookup.status === "expired") return reply.code(410).send({ error: "TOKEN_EXPIRED" });
    if (lookup.status !== "valid") return reply.code(400).send({ error: "INVALID_TOKEN" });

    const payload = signupPayloadSchema.parse(lookup.token.payload);
    return reply.send({ email: payload.email, provider: payload.provider });
  });

  app.post("/auth/google/complete", { config: strictRateLimit }, async (request, reply) => {
    const parsed = completeOAuthSignupRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidBody(reply, parsed.error.issues);

    const body = parsed.data;
    const lookup = await findAuthToken("OAUTH_SIGNUP", body.token);
    if (lookup.status === "expired") return reply.code(410).send({ error: "TOKEN_EXPIRED" });
    if (lookup.status !== "valid") return reply.code(400).send({ error: "INVALID_TOKEN" });

    const payload = signupPayloadSchema.parse(lookup.token.payload);
    const decision = evaluateRegistration({ ...body, email: payload.email });
    if (!decision.ok) return reply.code(422).send({ error: decision.error });
    // Check before the one-time token is spent, so the user can pick another name.
    if (await isUsernameUsed(body.username)) return reply.code(409).send({ error: "USERNAME_TAKEN" });

    if (!(await consumeAuthToken(lookup.token.id))) return reply.code(400).send({ error: "INVALID_TOKEN" });

    // Google or the reset link proved the mailbox, so an unverified account opened with this address in the meantime
    // does not block the registration.
    await closeUnverifiedAccount(payload.email);

    const meta = getRequestMeta(request);
    let account: Awaited<ReturnType<typeof createAccount>>;
    try {
      account = await createAccount({
        email: payload.email,
        username: body.username,
        passwordHash: payload.provider === "EMAIL" ? payload.passwordHash : null,
        emailVerified: true,
        birthMonth: body.birthMonth,
        birthYear: body.birthYear,
        market: body.market,
        locale: body.locale,
        marketing: decision.marketing,
        photoConsent: decision.photoConsent,
        guardianEmail: decision.guardianEmail,
        oauth: payload.provider === "GOOGLE" ? { provider: "GOOGLE", providerAccountId: payload.providerAccountId } : undefined,
        meta
      });
    } catch (error) {
      if (error instanceof EmailTakenError) return reply.code(409).send({ error: "EMAIL_TAKEN" });
      if (error instanceof UsernameTakenError) return reply.code(409).send({ error: "USERNAME_TAKEN" });
      throw error;
    }

    if (decision.guardianEmail && account.guardianToken && (await takeLimit(limits.guardianEmails(decision.guardianEmail)))) {
      await sendGuardianEmail(
        { guardianEmail: decision.guardianEmail, childEmail: payload.email, locale: body.locale, token: account.guardianToken },
        request.log
      );
    }

    await startSession(reply, account.userId, meta);
    return reply.code(201).send(await loadMe(account.userId));
  });
}
