# Smoki Friend for a Lifetime — Engineering Plan

**Next.js Initialization**: When starting work on the frontend, call the `init` tool from the
next-devtools-mcp server first so Next.js answers come from official documentation.

## Source Of Truth
- Product/UX proposal: "SMOKI / FRIEND FOR A LIFETIME — predlog digitalnog AI iskustva" (radna verzija 25.09.2026).
- This `AGENTS.md` is the active engineering source for implementation decisions.
- Legal texts (terms, privacy, consent) are client-owned.

## Product Summary
The user uploads one face photo and picks one "Smoki momenat" (Filmsko veče, Muzika, Gejming, Navijanje,
Iznenadi me). The app proposes a scene for each of the three periods (JUČE / DANAS / JEDNOG DANA), the user may
swap a single frame ("Zameni kadar"), and one tap makes all three AI photos. A short video is edited from the
generated scene photos (a montage, not an AI video model). Friends come after the solo story ("Moji ljudi"), and the
user can combine 1–9 favourite frames into a master film in the Galerija.

- Workflow and placeholder design follow the client's V2 clickable prototype
  (https://smoki-friend-for-a-lifetime-v2.marjan-stanisic.chatgpt.site/mobile/#home, adopted 2026-11-30): mobile
  first, adapted for desktop.
- Result order is fixed: photo → video → share. Photo and video are separate async jobs.
- Each single film is shareable immediately; sharing never waits for a master film.
- No points, leaderboards, daily missions or purchase requirements in the core flow.

## Stack (aligned with the Smoki project)
- Monorepo with npm workspaces: `frontend`, `backend`, `packages/shared`.
- Frontend: Next.js 16 (App Router) + React 19 + TanStack Query on `app.<domain>`.
- Backend: Fastify 5 + TypeScript (ESM) on `api.<domain>`.
- Database: PostgreSQL 16 via Prisma 6.
- Cache/locks/rate-limit: Valkey (Redis protocol, ioredis).
- Async jobs: dedicated worker process (`src/worker.ts`, `PROCESS_ROLE=api|worker|all`), DB-backed
  job table with statuses, retries and per-user limits (same pattern as Smoki avatar jobs).
- Storage: private S3-compatible bucket (RustFS locally), keys `users/{userId}/{kind}/{id}.{ext}`.
  User photos and generated media are never public; the browser reads them only through
  `GET /media/:id` (session required, owner only, `cache-control: private`).
- AI: provider abstraction in `backend/src/modules/generation/providers/` selected by `AI_PROVIDER`:
  `mock` (default; placeholder image built from the user's photo, no external calls) or `gemini`
  (API key, or Vertex AI with `GEMINI_USE_VERTEX=true` — preferred for production because of
  zero data retention). No AI video model (decided 2026-11-30): videos are made by a video editing
  (montage) tool from the generated AI scene photos.
- Final film montage: ffmpeg in the worker.

## Markets And Languages
- Markets: `SRB`, `BIH`, `HRV`, `MKD`, `AUT`. Same app everywhere; only language changes.
- Locales: `sr` (default), `bs`, `hr`, `mk`, `de`.
- Country is stored independently from UI language.

## Core Decisions
- Store all timestamps in UTC; display in the user's local timezone.
- Keep business logic in domain services, not route handlers.
- Scenes are data: 15 scenes for v1, each with territory and allowed life periods/age ranges.
  The UI only offers scenes valid for the selected age (e.g. "Ekipa ispred škole" not offered at 65).
- Generation limits (attempts per user/day, retries) are configuration, not code.
- Domain rules live in `packages/shared/src/domain` and are used by both frontend and backend:
  - Life period age ranges (agreed 2026-10-07): YESTERDAY 6..(current-5), TODAY = current,
    SOMEDAY (current+10)..85. A period is unavailable if its range would be empty.
  - Scene catalog v1 (15 scenes) with per-scene min/max age; the DB is seeded from it
    (`npm run db:seed -w @sffl/backend`).
- Only month and year of birth are stored (not the full date); age is derived with `getAge`, which
  treats the birth month as "birthday not yet passed" (conservative for every age gate).
- Minimum user age is 12. Users below the market's digital consent age need a parent/guardian
  confirmation (email link) before they can upload photos. `digitalConsentAgeByMarket` in
  `packages/shared/src/domain/age.ts` holds TEMPORARY values (SRB 15, BIH 16, HRV 16, MKD 14, AUT 14)
  that the client's legal team must confirm. Marketing consent is offered from 18.
- Auth: email + password (scrypt) and Google (OAuth code flow with PKCE). Sessions are DB rows with a
  hashed token in an HttpOnly cookie shared by `app.` and `api.` (`SESSION_COOKIE_DOMAIN`).
  Google only accepts http redirect URIs on localhost, so OAuth start/callback run on
  `OAUTH_PUBLIC_BASE_URL` (http://localhost:4100 locally) and hand over to `API_URL` with a one-time
  LOGIN_TICKET that sets the cookie. New Google users finish registration at `/register/complete`.
- Password rules (shared `checkPasswordStrength`): 8-200 characters, at least one letter and one digit,
  not equal to the email. The API answers 422 `WEAK_PASSWORD`; forms show the specific rule inline.
- Registration is validated twice with the same shared rules: inline per-field errors in the forms
  (`frontend/app/lib/profile.ts`, `frontend/app/lib/validation.ts`) and zod + `evaluateRegistration`
  on the API. Emails are trimmed and lowercased before validation.
- Password reset: `/auth/password/forgot` always answers 202 (no account enumeration) and emails a
  60-minute single-use link; `/auth/password/reset` sets the new password, marks the email verified,
  ends all other sessions, emails a "password changed" notice and signs the user in.
- Legal texts and their versions will be added later by the client; `LEGAL_*_VERSION` env values are
  placeholders until then.
- Single-use tokens (email verification, login ticket, OAuth sign-up, password reset) live in `AuthToken`, hashed.
  Request logs never include query strings.
- A user can create moments only when `readiness.canCreate` is true: email verified, guardian
  confirmed when required, photo-processing consent given.
- Account deletion anonymises the email, removes sessions/tokens/OAuth links/guardian data, revokes
  consents and sets `deletedAt`; the worker then purges storage objects and deletes the user row
  with all moments, jobs and media (`ACCOUNT_PURGE_INTERVAL_MINUTES`).
- Photo upload (`POST /photos`): jpeg/png/webp, max `PHOTO_MAX_BYTES`, min side `PHOTO_MIN_DIMENSION`;
  sharp normalises (rotate, resize to 1600, JPEG, metadata stripped), then an AI face check must find
  exactly one clear, unobstructed face. The source photo is kept until account deletion.
- Photo generation: `POST /moments` and `POST /moments/:id/regenerate` enqueue a PHOTO job; limit
  `GENERATIONS_PER_PERIOD_PER_DAY` (default 3) per moment in a rolling 24 h window; retries with
  backoff up to `GENERATION_MAX_ATTEMPTS`; global provider throttle `AI_REQUESTS_PER_MINUTE` in Valkey.
  A failed regenerate keeps the previous photo (the error is still shown); a model refusal is reported as
  `GENERATION_BLOCKED`. Prompts are built server-side from `Scene.aiPrompt` (`buildPhotoPrompt`); users never
  write prompts. Scene prompts are brand-free: past moments are set in their calendar year (period look),
  companions match the target age, no third-party brands, neutral local text (e.g. a birthday banner) is
  allowed. The Smoki package appears only when `PRODUCT_REFERENCE_IMAGE` (real packshot) is configured.
- Past moments ("Juče") use two steps, chosen in the likeness experiment (variant E, `poc:photos --variants`):
  1) `AgedPortrait`: a neutral portrait at the target age, made once per source photo and age (stored as
  `AGED_PORTRAIT`, reused for every scene and regeneration); 2) the scene with that portrait as the first reference
  and today's photo second, plus stable `faceTraits` (described once per source photo), close framing and a calm
  expression (cheering allowed for SPORT_CHEERING, face visible). A strict likeness check against the portrait
  regenerates once when the score is <= 4 (same job, no extra user limit). "Danas" and "Sutra" stay single-step.
- Image model: `gemini-nano-banana-2.1` on Vertex AI, location `global` (Nano Banana 2 /
  `gemini-3.1-flash-image` is being retired). Proof-of-concept runner: `npm run poc:photos -w @sffl/backend`.
- Every stored file is a `MediaAsset` row pointing to a private storage key (source photo,
  generated photo, video, final film). One `Moment` per user per life period.
- `GenerationJob` is the queue table (status + runAfter + lock) and the source for limits/cost analytics.
- Scene copy: `SceneTranslation` per locale; missing locales fall back to Serbian.
- Users can delete their account and all photos/generated media.
- Parent link (option b, 2026-10-14): minors above the consent age (e.g. 15–17 in Serbia) may name a parent on
  "Moj nalog" (`POST/DELETE /me/parent-link`); it reuses `GuardianConsent` (no migration) and the parent confirms on
  `/guardian-consent` (copy depends on `purpose`). A confirmed parent with that email may share photos with them.
- Emails share one branded layout (`renderEmail`): the official Smoki logo (`frontend/public/email/smoki-logo.png`,
  default `APP_URL/email/smoki-logo.png`, override with `EMAIL_LOGO_URL`),
  "Friend for a Lifetime", button plus plain-link fallback, campaign and "automatic message" footer.
- Ages are picked by the app, not the user (agreed 2026-10-14): a random age inside the period range and the scene's
  age range (`getSceneAgeRange`, `chooseMomentAge`). Ranges: Juče 6–23 (at most current age − 5), Danas = current
  age, Jednog dana current +10 to +30 (at most 85). "Napravi ponovo" keeps the age; another scene keeps it when it fits.
  Changes in V2 step 2 (agreed 2026-11-30): the app proposes an age and the user may change it within Juče 6–12
  (childhood), Danas fixed, Jednog dana current +10 to 90; a scene that does not fit the chosen age is swapped for
  another scene of the same moment.
- The real Smoki package is in every scene when `backend/assets/smoki-pakovanje.webp` exists
  (`PRODUCT_REFERENCE_IMAGE`); placement per scene, shared with the group in shared photos, design always as in the
  packshot. A missing file only turns the package off.
- "Zajednički trenutak" (shared moment, `modules/shared`): unlocks when all three periods have a photo and the
  user has a username (chosen at registration or on the account page). One per user: a period (Juče / Danas /
  Jednog dana) and a scene; everyone is moved by the same number of years (`yearsOffset`, chosen at random from the
  owner's age, so the photo is from one calendar year); for Juče each person's aged portrait is the reference. A
  friend whose age on the photo would be impossible or outside the scene cannot join (`INVITE_PERIOD_AGE`; the owner
  sees the reason next to the invite, `SharedInvite.problem`). Up to 3 friends invited by email or username (10 invites/day, link valid
  `INVITE_TTL_HOURS`, default 48; token in the request body, page `/invite?token=`). Each acceptance queues a
  `SHARED_PHOTO` job with everyone (owner reference first, per-person likeness check, one retry); the owner may
  regenerate 3×/24 h (`GenerationJob.manual`). Age rule: adults with adults, minors with minors; adult + minor only
  when the adult's email is the minor's confirmed guardian email; the scene must fit every age. Email invites check
  the age rule only on acceptance (never reveal whether an address has an account). The photo belongs to the owner
  and is visible to everyone on it; when someone leaves or deletes the account it is deleted and made again
  without them. Emails: invite, accepted, photo ready. Inclusion in the final film is still open.
  V2 (agreed 2026-11-30, step 2): up to 4 friends; the AI group photo stays and a group film is added.
- V2 prototype decisions (2026-11-30):
  - Smoki moments replace territories as the user's choice. `packages/shared/src/domain/moments.ts` maps each moment to
    scenes of the current catalog per period (first available = proposal, the rest = "Zameni kadar"; "Iznenadi me"
    shuffles a pool). This mapping is temporary until the moment-based catalog (step 2).
  - Master film: the user picks 1–9 frames (solo and shared) in the Galerija, in order; it replaces the automatic
    final film after three periods.
  - Videos and films are montages of generated photos (ffmpeg in the worker); there is no AI video.
  - Placeholder illustrations from the prototype (fictional people) live in `frontend/public/placeholders/` and are
    only shown as examples, never as the user's result.
  - Image prompts and checks follow the client's "Smoki – vizuelna direkcija" (SharePoint): one action and one
    visual gag per frame, past = childhood memory in the look of a family photo of that era, imaginative but warm
    future, packaging per period (old / current / evolved), everyone the same age in shared photos, continuity across
    the three periods, a quality check for likeness, hands and duplicate products (step 2).
- Frontend (V2 step 1): `AppShell` with a bottom tab bar on phones (Moja priča / Moji ljudi / Moji filmovi /
  Galerija) and the same tabs in the header on desktop, plus Novosti and Nalog. Screens: `/` (landing), `/example`,
  `/story` (moment picker), `/story/photo`, `/story/plan?moment=`, `/story/result` (progress, then a slideshow preview
  until the film exists), `/story/frame/[period]`, `/people`, `/films`, `/gallery`, `/news`, `/account`. Until the
  story model exists the user has one story: a new moment regenerates the three existing photos (after a
  confirmation, counts against the daily limit).

## Local Development
- Domains: `app.smoki.local` (Next.js :3100) and `api.smoki.local` (Fastify :4100) through the local nginx
  (`dev/nginx/smoki.local.conf`); Caddy is an optional compose profile (`proxy`).
- Services: `npm run dev:services` (Postgres, Valkey, RustFS, Mailpit). All local emails land in
  Mailpit at http://localhost:8025.
- Ports are project-specific so this app can run alongside Smoki (3000/4000/5432):
  frontend 3100, API 4100, worker health 4101, Postgres 5433, Valkey 6380, storage 9000/9001,
  Mailpit 1025 (SMTP) / 8025 (inbox).
- Do not run `npm run build` while dev servers are running; use dev servers for iteration.
- Git commits carry no AI attribution lines.

## Deployment
- Dev server: Hetzner, domains `smoki-dev.prowebsystems.rs` (app), `api.smoki-dev.prowebsystems.rs` (API),
  `mail.smoki-dev.prowebsystems.rs` (Mailpit); DNS A records at Unlimited (cPanel zone editor).
- Push to `main` → CI → `deploy.yml` (rsync + docker compose on the server). Details in `deploy/README.md`.
- Server secrets live only in `/opt/sffl/.env.production`, generated on the server; GitHub holds only the
  deploy SSH key (`HETZNER_SSH_KEY`) and the server address (`HETZNER_HOST` variable).
- Caddy terminates HTTPS; postgres, valkey and storage are not exposed outside the Docker network.

## Workflow (project skills in `.claude/skills/`)
- `implement-feature`: plan first, get the user's approval, then implement, document, verify and commit.
- `add-api-endpoint`: Fastify module layout, zod validation, error codes, service tests.
- `db-change`: Prisma schema changes, migrations (run on the user's Mac), idempotent seed.
- `verify`: lint, typecheck, test and build before every commit.
- `commit`: conventional commits in English, no AI attribution, no secrets.

## Delivery Phases
1. Foundation setup — monorepo, skeletons, local environment, CI. (done)
2. Domain + data — Prisma models: User, Consent, MediaAsset, Scene, SceneTranslation, Moment,
   GenerationJob, FinalFilm, ShareLink; scene catalog seed with age rules; `GET /scenes`. (done)
3. Auth + consent — email/password + Google sign-in, email verification, sessions, consents,
   guardian consent for minors, account deletion, branded home and auth screens. (done)
4. Photo pipeline — upload to private storage, face check, AI photo job (mock provider), status polling,
   regenerate with limits, account purge, `/story` screen with moment builder. (done)
   V2 step 1 — prototype-based mobile-first UI and moment flow on the existing API. (done)
   V2 step 2 — story model (several stories per user, all three frames in one request, "Zameni kadar"), user-chosen
   ages, moment-based scene catalog and prompts per the visual direction, packaging per period, 4 friends + group film.
5. Video pipeline — montage job that edits a video from the generated scene photos (no AI video),
   queue/status, fallback on failure.
6. "Moji filmovi" — film library, Galerija and the master film (1–9 chosen frames) montage job.
7. Sharing + return — export, share links/landing for friends, Novosti and meaningful reminders.
8. Admin + analytics — success rate, limits, cost per generation, funnel.
9. Deployment — dev server on Hetzner with automatic deploy from `main` (see `deploy/README.md`);
   production infrastructure and load test before the 2027-01-01 launch.

## Open Decisions (from the proposal)
- Film length and format; master film length.
- A real packshot of the old Smoki package for past frames (needed for packaging per period).
- AI provider for production (recommended: Gemini on Vertex AI); fallback rules.
- Minimum user age, consents, other people in frame, moderation, retention and deletion.
- Final translations, timezone for campaign start/end, server/storage capacity.
