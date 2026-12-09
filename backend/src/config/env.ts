import { existsSync } from "node:fs";
import { z } from "zod";

const emptyAsUndefined = (value: unknown) =>
  value === "" || value === null ? undefined : value;

const optionalString = z.preprocess(emptyAsUndefined, z.string().min(1).optional());

const booleanFromEnv = (defaultValue: boolean) =>
  z.preprocess((value) => {
    const normalized = emptyAsUndefined(value);
    if (normalized === undefined) return defaultValue;
    if (typeof normalized === "string") return normalized.trim().toLowerCase() === "true";
    return normalized;
  }, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PROCESS_ROLE: z.enum(["api", "worker", "all"]).default("api"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(4100),
  WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(4101),

  APP_URL: z.string().url().default("http://app.smoki.local"),
  API_URL: z.string().url().default("http://api.smoki.local"),
  CORS_ORIGINS: optionalString,

  DATABASE_URL: z.string().min(1),
  VALKEY_URL: optionalString,

  SESSION_COOKIE_NAME: z.string().default("sffl_session"),
  SESSION_COOKIE_DOMAIN: optionalString,
  SESSION_COOKIE_SECURE: booleanFromEnv(false),
  SESSION_COOKIE_SAME_SITE: z.enum(["Lax", "Strict", "None"]).default("Lax"),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),

  STORAGE_ENDPOINT: optionalString,
  STORAGE_REGION: z.string().default("us-east-1"),
  STORAGE_BUCKET: optionalString,
  STORAGE_ACCESS_KEY_ID: optionalString,
  STORAGE_SECRET_ACCESS_KEY: optionalString,
  STORAGE_FORCE_PATH_STYLE: booleanFromEnv(false),

  // Email (Mailpit locally: SMTP_HOST=localhost, SMTP_PORT=1025)
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanFromEnv(false),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  /**
   * Dev servers: only these recipients get real email (comma-separated addresses, plus tags included, or "@domain");
   * everyone else's email goes to SMTP_CATCH_HOST (Mailpit). Empty = every email through SMTP_HOST.
   */
  SMTP_ALLOWED_RECIPIENTS: optionalString,
  SMTP_CATCH_HOST: optionalString,
  SMTP_CATCH_PORT: z.coerce.number().int().positive().default(1025),
  MAIL_FROM: z.string().default("Smoki Friend for a Lifetime <no-reply@smoki.local>"),
  /** Public URL of the Smoki logo for email headers; default APP_URL/email/smoki-logo.png. Read by auth/emails.ts. */
  EMAIL_LOGO_URL: optionalString,

  // Token lifetimes
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(48),
  GUARDIAN_CONSENT_TTL_DAYS: z.coerce.number().int().positive().default(14),
  OAUTH_SIGNUP_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  /** Accounts whose email is not verified this many days after registration are closed by the worker; 0 = never. */
  UNVERIFIED_ACCOUNT_DAYS: z.coerce.number().int().nonnegative().default(7),
  /** How long a "Zajednički trenutak" invite link stays valid. */
  INVITE_TTL_HOURS: z.coerce.number().int().positive().default(48),

  // Google sign-in. Google only accepts http redirect URIs on localhost, so locally the OAuth
  // endpoints are reached through http://localhost:4100 while the session cookie is set on API_URL.
  GOOGLE_OAUTH_CLIENT_ID: optionalString,
  GOOGLE_OAUTH_CLIENT_SECRET: optionalString,
  OAUTH_PUBLIC_BASE_URL: optionalString,

  // Versions of the client-owned legal texts the user accepts
  LEGAL_TERMS_VERSION: z.string().default("draft-2026-10"),
  LEGAL_PRIVACY_VERSION: z.string().default("draft-2026-10"),
  LEGAL_PHOTO_PROCESSING_VERSION: z.string().default("draft-2026-10"),
  LEGAL_MARKETING_VERSION: z.string().default("draft-2026-10"),
  /** Friends may make AI films with the user (FRIENDS_AI consent, 2026-12-09); text from the client's legal team. */
  LEGAL_FRIENDS_AI_VERSION: z.string().default("draft-2026-12"),

  // Photos and AI generation
  PHOTO_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  PHOTO_MIN_DIMENSION: z.coerce.number().int().positive().default(512),
  /**
   * Face photos per account in 24 h that reach the paid face check (rejected ones count too); fewer before the email
   * is verified (decided 2026-12-09).
   */
  PHOTO_UPLOADS_PER_DAY: z.coerce.number().int().positive().default(10),
  PHOTO_UPLOADS_PER_DAY_UNVERIFIED: z.coerce.number().int().positive().default(5),
  GENERATIONS_PER_PERIOD_PER_DAY: z.coerce.number().int().positive().default(3),
  /** New stories per user in a rolling 24 h (each story is up to three AI photos; deleted stories still count). */
  STORIES_PER_DAY: z.coerce.number().int().positive().default(3),
  /** New films with friends per author in a rolling 24 h (open client question 11; deleted ones count). */
  GROUP_STORIES_PER_DAY: z.coerce.number().int().positive().default(2),
  GENERATION_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  GENERATION_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  AI_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(30),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
  JOB_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  JOB_STALE_MINUTES: z.coerce.number().int().positive().default(15),
  ACCOUNT_PURGE_INTERVAL_MINUTES: z.coerce.number().int().positive().default(10),

  /** mock: no API calls, placeholder images; gemini: Gemini API or Vertex AI (GEMINI_USE_VERTEX). */
  AI_PROVIDER: z.enum(["mock", "gemini"]).default("mock"),
  MOCK_GENERATION_DELAY_MS: z.coerce.number().int().min(0).default(4000),
  MOCK_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  MOCK_FACE_CHECK: z.enum(["pass", "reject"]).default("pass"),

  GEMINI_API_KEY: optionalString,
  GEMINI_USE_VERTEX: booleanFromEnv(false),
  GOOGLE_CLOUD_PROJECT: optionalString,
  GOOGLE_CLOUD_LOCATION: z.string().default("global"),
  GEMINI_IMAGE_MODEL: z.string().default("gemini-nano-banana-2.1"),
  GEMINI_CHECK_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_IMAGE_ASPECT_RATIO: z.string().default("3:4"),
  /**
   * Packshot of the real Smoki package, sent to the image model so the package appears in every scene.
   * Relative paths start in the backend folder. A missing file only turns the package off (logged once).
   */
  PRODUCT_REFERENCE_IMAGE: z.preprocess(emptyAsUndefined, z.string().default("assets/smoki-pakovanje.webp")),
  /**
   * Packshot of the retro Smoki package for Juče (visual direction: the package of that era; the client's creative
   * reference from the V2 prototype). Without the file Juče uses PRODUCT_REFERENCE_IMAGE.
   */
  PRODUCT_REFERENCE_IMAGE_PAST: z.preprocess(emptyAsUndefined, z.string().default("assets/smoki-pakovanje-retro.webp")),
  /**
   * Quality check after every solo photo (likeness, age, hands, duplicate products, packaging); a failed photo is
   * made once more in the same job, without using the user's limit. One extra AI check call per photo.
   */
  PHOTO_QA_CHECK: booleanFromEnv(true),
  /** ffmpeg binary for the film montage (phase 5); installed in the backend image. */
  FFMPEG_PATH: z.string().default("ffmpeg"),
  /** Optional licensed music for the films (relative paths start in the backend folder); silent until set. */
  FILM_MUSIC_FILE: optionalString,
  /** Master films a user may start per rolling 24 h (deleted ones still count). */
  MASTER_FILMS_PER_DAY: z.coerce.number().int().positive().default(5),
  /**
   * Reminder emails (phase 7): only to users with marketing consent, only during the campaign (UTC dates, the end
   * date included), checked every REMINDER_INTERVAL_MINUTES by the worker.
   */
  REMINDERS_ENABLED: booleanFromEnv(true),
  CAMPAIGN_START: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default("2027-01-01"),
  CAMPAIGN_END: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default("2027-03-31"),
  REMINDER_INTERVAL_MINUTES: z.coerce.number().int().positive().default(60),
  /** Comma-separated accounts allowed to use AI (empty = everyone). For the public dev server. */
  AI_ALLOWED_EMAILS: z.string().optional(),
  /** Photo generations per rolling 24 h for the whole server (0 = no cap). */
  AI_DAILY_CAP: z.coerce.number().int().nonnegative().default(0),
  /**
   * Metered AI cost per day in USD (day in STATS_TIME_ZONE, AI_PRICE_* estimates) for the whole server (0 = no
   * budget). When it is reached, no new AI job starts until the next day (decided 2026-12-09).
   */
  AI_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(0),
  /** Service-account key for Vertex AI on servers; read by the Google SDK. */
  GOOGLE_APPLICATION_CREDENTIALS: z.string().optional(),

  /**
   * Admin statistics (phase 8). Comma-separated accounts that may open /admin (our team only; empty = nobody).
   * Days of the statistics follow STATS_TIME_ZONE.
   */
  ADMIN_EMAILS: z.string().optional(),
  STATS_TIME_ZONE: z
    .string()
    .default("Europe/Belgrade")
    .refine((zone) => isTimeZone(zone), "unknown time zone"),
  /**
   * AI prices in USD per million tokens, for the cost statistics (the provider's billing is the source of truth;
   * defaults from the public Gemini price list, image output = generated image tokens).
   */
  AI_PRICE_IMAGE_INPUT_PER_MILLION_TOKENS: z.coerce.number().nonnegative().default(0.3),
  AI_PRICE_IMAGE_OUTPUT_PER_MILLION_TOKENS: z.coerce.number().nonnegative().default(30),
  AI_PRICE_CHECK_INPUT_PER_MILLION_TOKENS: z.coerce.number().nonnegative().default(0.3),
  AI_PRICE_CHECK_OUTPUT_PER_MILLION_TOKENS: z.coerce.number().nonnegative().default(2.5)
});

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Admin accounts (lowercase emails) from ADMIN_EMAILS. */
export function adminEmails(env: Pick<Env, "ADMIN_EMAILS">): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  if (result.data.NODE_ENV === "production" && !result.data.CORS_ORIGINS) {
    throw new Error("CORS_ORIGINS must be set in production.");
  }

  const aiIssue = checkAiConfig(result.data);
  if (aiIssue) throw new Error(`Invalid AI configuration: ${aiIssue}`);

  return result.data;
}

/** Fails fast at start-up instead of on the first generation. */
export function checkAiConfig(
  env: Pick<Env, "AI_PROVIDER" | "GEMINI_USE_VERTEX" | "GOOGLE_CLOUD_PROJECT" | "GEMINI_API_KEY" | "GOOGLE_APPLICATION_CREDENTIALS">,
  fileExists: (path: string) => boolean = existsSync
): string | null {
  if (env.AI_PROVIDER !== "gemini") return null;
  if (env.GEMINI_USE_VERTEX) {
    if (!env.GOOGLE_CLOUD_PROJECT) return "GOOGLE_CLOUD_PROJECT is required with GEMINI_USE_VERTEX=true";
    if (env.GOOGLE_APPLICATION_CREDENTIALS && !fileExists(env.GOOGLE_APPLICATION_CREDENTIALS)) {
      return `GOOGLE_APPLICATION_CREDENTIALS file not found: ${env.GOOGLE_APPLICATION_CREDENTIALS}`;
    }
    return null;
  }
  return env.GEMINI_API_KEY ? null : "GEMINI_API_KEY is required unless GEMINI_USE_VERTEX=true";
}

/** Public base URL of the OAuth endpoints (start + callback). */
export function getOAuthBaseUrl(env: Env): string {
  return (env.OAUTH_PUBLIC_BASE_URL ?? env.API_URL).replace(/\/$/, "");
}

export function isGoogleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}
