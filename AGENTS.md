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
  job table with statuses, retries and per-user limits (same pattern as Smoki avatar jobs). Review of 2026-12-09:
  a running job's lock is refreshed every minute (heartbeat), so only a dead worker's job is requeued after
  `JOB_STALE_MINUTES`; such a lost run counts as an attempt and a run past `maxAttempts` fails with `WORKER_LOST`
  (a job that keeps killing the worker is not paid forever). A stopping worker (deploy) finishes its jobs for up to
  100 s and gives the rest back to the queue without using an attempt (compose `stop_grace_period: 2m`). A file
  saved before its database row is removed again when the row cannot be written; the account purge also deletes
  whatever is left under `users/{userId}/`.
- Storage: private S3-compatible bucket (RustFS locally), keys `users/{userId}/{kind}/{id}.{ext}`.
  User photos and generated media are never public; the browser reads them only through
  `GET /media/:id` (session required, owner only, `cache-control: private`).
- AI: provider abstraction in `backend/src/modules/generation/providers/` selected by `AI_PROVIDER`:
  `mock` (default; placeholder image built from the user's photo, no external calls) or `gemini`
  (API key, or Vertex AI with `GEMINI_USE_VERTEX=true` — preferred for production because of
  zero data retention). No AI video model (decided 2026-11-30): videos are made by a video editing
  (montage) tool from the generated AI scene photos.
- Film montage: ffmpeg in the worker (`FFMPEG_PATH`), text overlays and closing card drawn with resvg from the bundled
  Nunito font (`backend/assets/fonts`, OFL) so films look the same on every machine.

## Markets And Languages
- Markets: `SRB`, `BIH`, `HRV`, `MKD`, `AUT`. Same app everywhere; only language changes.
- Locales: `sr` (default), `bs`, `hr`, `mk`, `de`.
- Country is stored independently from UI language.

## Core Decisions
- Store all timestamps in UTC; display in the user's local timezone.
- Keep business logic in domain services, not route handlers.
- Scenes are data. Catalog v2 (V2 step 2b, 2026-12-01): 36 scenes, 4 Smoki moments × 3 periods × 3 scenes, each with
  one period, an age range, a concrete action, ONE visual gag and the package placement at its real size. The first
  scene of a moment and period is the proposal, the others are the "Zameni kadar" options; the three periods of a moment
  share one ritual (`momentRituals`). The draft was written by us; the client reviews scenes and copy. The UI only
  offers scenes of the period that fit the chosen age.
- Generation limits (attempts per user/day, retries) are configuration, not code.
- Domain rules live in `packages/shared/src/domain` and are used by both frontend and backend:
  - Life period age ranges (V2, agreed 2026-11-30; `getPeriodAgeRange`): YESTERDAY 6..min(12, current-5),
    TODAY = current, SOMEDAY (current+10)..90. A period is unavailable if its range would be empty.
  - Scene catalog (`sceneCatalog`, 36 active v2 scenes; `legacySceneCatalog`, the 15 v1 scenes kept inactive so older
    photos keep their scene) with per-scene min/max age; the DB is seeded from it (`npm run db:seed -w @sffl/backend`).
    `Scene.moment` and `Scene.period` are null for v1 scenes. Every moment has a scene for every age a period can show
    (tested).
- Only month and year of birth are stored (not the full date); age is derived with `getAge`, which
  treats the birth month as "birthday not yet passed" (conservative for every age gate).
- Minimum user age is 12. Users below the market's digital consent age need a parent/guardian
  confirmation (email link) before they can upload photos. `digitalConsentAgeByMarket` in
  `packages/shared/src/domain/age.ts` holds TEMPORARY values (SRB 15, BIH 16, HRV 16, MKD 14, AUT 14)
  that the client's legal team must confirm. Marketing consent is offered from 18.
- Checks against a fake parent (decided 2026-12-07; an email link cannot prove parenthood, the law asks for reasonable
  efforts). On `/guardian-consent` the guardian gives their birth year (adult, `GUARDIAN_NOT_ADULT`) and declares to be
  the parent or legal guardian. Refused on confirmation, never when the child types the address (so the child never
  learns anything about an address): an address of a minor's account (`GUARDIAN_EMAIL_NOT_ALLOWED`) and more than
  `GUARDIAN_MAX_CHILDREN` (5) confirmed children per address (`GUARDIAN_LIMIT_REACHED`; `checkGuardianConfirmation`).
  `GUARDIAN_CONTROL_EMAIL_HOURS` (48) after a confirmation the worker sends a control email with a new link
  (`sendGuardianControlEmails`, `GuardianConsent.controlSentAt`). The page and that email offer "Nisam roditelj ovog
  korisnika" (`POST /guardian-consent/revoke`): a young child's account is closed (the child is told by email) and its
  photos purged; a teenager's parent link is removed. The link does this for `GUARDIAN_REVOKE_DAYS` (30) after the last
  email to the guardian (request or control email; decided 2026-12-09, `guardianRevokeOpen`), later 410
  `REVOKE_EXPIRED` and the guardian contacts support, so an old or forwarded email cannot close an account months
  later. Open for the client and legal team: the parent's own verified account, SMS/card/ID checks, or a minimum age
  equal to the consent age.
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
- Password reset: `/auth/password/forgot` says whether the address has an account (decided 2026-12-06; registration
  already reveals it): 404 `EMAIL_NOT_FOUND` (the form offers registration), 429 `RESET_EMAIL_LIMIT` after 3 links per
  address / hour, 503 `EMAIL_NOT_SENT` when sending failed, otherwise 202 and a 60-minute single-use link; at most
  10 lookups per IP / hour. Sign-in still never says whether an address exists. `/auth/password/reset` sets the new
  password, ends all other sessions, emails a "password changed" notice and signs the user in. For an account that was
  never verified it does not keep the account (see the security rules): it answers `completeSignupToken` and the owner
  finishes a fresh registration.
- Legal texts and their versions will be added later by the client; `LEGAL_*_VERSION` env values are
  placeholders until then.
- Single-use tokens (email verification, login ticket, OAuth sign-up, password reset) live in `AuthToken`, hashed.
  The worker deletes tokens a week after they expire (`deleteOldAuthTokens`). Request logs never include query strings
  or public link tokens (`/share/:token`).
- Security rules (review of 2026-12-03):
  - Google sign-in links an existing account only when its email is verified. An unverified account with that
    address may belong to someone without the mailbox (pre-hijacking): it is closed (`deleteAccount`, sessions end)
    and the Google user registers afresh (`googleSignInFor`). A password reset link does the same for an unverified
    account (added 2026-12-03): the account is closed and the owner finishes the registration on `/register/complete`
    with the new password and the address verified (`OAUTH_SIGNUP` token with provider `EMAIL`, `signupPayloadSchema`).
    Finishing that form also closes an unverified account opened with the address in the meantime
    (`closeUnverifiedAccount`).
  - Accounts not verified within `UNVERIFIED_ACCOUNT_DAYS` (default 7, 0 = never) of registration are closed by the
    worker before the account purge (`closeExpiredUnverifiedAccounts`), so an address cannot be held forever; the
    verification email says so. Their photo (allowed before verification since 2026-12-07) goes with them.
  - Limits per address/account on top of the per-IP route limits (`lib/throttle.ts`, Valkey, addresses hashed,
    fail open without Valkey): 10 failed sign-ins per email / 15 min (then 429 also with the right password),
    5 "email taken" registration answers per IP / hour, 10 "forgot password" lookups per IP / hour, 3 reset emails per
    address / hour, 5 verification and 5 guardian/parent emails per address / 24 h, `INVITES_PER_DAY` invites per
    owner / 24 h, `PHOTO_UPLOADS_PER_DAY` (10) face photos per account / 24 h that reach the paid face check
    (`PHOTO_UPLOADS_PER_DAY_UNVERIFIED`, 5, before the email is verified; `UPLOAD_LIMIT_REACHED`). A sign-in with an
    unknown email runs a decoy scrypt check (same response time).
  - Request limits per minute (decided 2026-12-09, `lib/rate-limit-key.ts`): signed-in requests are counted per
    session (200), because behind a mobile carrier's shared address (CGNAT) many people have one IP; the address as a
    whole has a ceiling of 600 (`limits.ipRequests`) so made-up cookies get no extra room. Sign-in, registration,
    password, email-link and public share routes stay per IP.
  - Daily limits that start paid AI jobs or films (stories, "Napravi ponovo", shared photo, master film) are checked
    again inside a transaction under a Postgres advisory lock (`lib/locks.ts`), so parallel requests cannot exceed
    them; these routes also have their own per-IP limit. Since 2026-12-09 also invite creation and acceptance
    (`shared:<id>`): the number of friends and open invites and the adult/minor rule are checked again under the
    lock, so two people accepting a link at the same moment cannot both join against the rules.
  - Unexpected errors (5xx) answer `{ error: "INTERNAL_ERROR" }` and are logged; their message never reaches the
    client (Prisma `errorFormat: "minimal"`). Unknown routes answer 404 `NOT_FOUND`.
  - CSRF: POST/PUT/DELETE with an `Origin` header outside `CORS_ORIGINS` get 403 `FORBIDDEN_ORIGIN` (SameSite=Lax
    does not cover other subdomains of the same site); requests without Origin (mail clients, servers) pass.
  - Uploads larger than 40 MP are rejected before decoding (`PHOTO_DIMENSIONS_TOO_LARGE`).
  - Invites by email are shown to and answered by an account only once its email is verified. A username invite that
    the age rules do not allow answers `INVITE_NOT_POSSIBLE` (it no longer says which rule failed; that an invite is
    refused still hints at the age, which only a check on acceptance, as for email invites, would hide). Someone who
    cannot accept an email or link invite gets one answer for every reason, `INVITE_CANNOT_JOIN` (decided
    2026-12-09: a forwarded link must not reveal a minor in the group); the owner sees the reason next to the invite.
  - Post-login redirects accept only paths that stay on the app (`safeRedirect`, no `/\host`).
  - Caddy adds HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and a `Permissions-Policy` to the app and
    API (not Mailpit); Next.js sends no `x-powered-by`. Every app page has a Content-Security-Policy with a nonce per
    request (`frontend/proxy.ts`, `lib/csp.ts`: scripts only with the nonce, images, video and API calls only from the
    app and the API, no framing); Caddy adds `frame-ancestors 'none'` where no policy was sent.
  - The API and the worker run as the deploy user, not root (`user: SFFL_UID:SFFL_GID`, written by `deploy.sh`; it
    owns `/opt/sffl/secrets`); the deploy fails if the backend cannot read a file given there.
  - Open for production: a real SMTP account instead of Mailpit; `AI_DAILY_CAP` and `AI_DAILY_BUDGET_USD` set on the
    server, and a budget alert in Google Cloud billing.
- A user can create moments only when `readiness.canCreate` is true: email verified, guardian
  confirmed when required, photo-processing consent given. The photo may come earlier (`readiness.canUploadPhoto`:
  photo consent and the guardian's consent when required, no verified email).
- Photo at registration (decided 2026-12-07): the email and Google sign-up forms ask for the face photo and the photo
  consent (`photoConsent`, recorded with the account), required unless a guardian has to consent first; then the form
  says the photo comes after the parent confirms. The photo is sent right after the account is made; when the face
  check refuses it, the account stays and the form offers another photo or "Nastavi bez fotografije".
- Account deletion anonymises the email, removes sessions/tokens/OAuth links/guardian data, revokes
  consents and sets `deletedAt`; the worker then purges storage objects and deletes the user row
  with all stories, moments, jobs and media (`ACCOUNT_PURGE_INTERVAL_MINUTES`).
- Photo upload (`POST /photos`): jpeg/png/webp, max `PHOTO_MAX_BYTES`, min side `PHOTO_MIN_DIMENSION`;
  sharp normalises (rotate, resize to 1600, JPEG, metadata stripped), then an AI face check must find
  exactly one clear, unobstructed face. The source photo is kept until account deletion.
- Stories (V2 step 2a, 2026-12-01): a user may have several stories. `Story` = the chosen Smoki moment plus one
  `Moment` (frame) per life period. `POST /stories` creates the whole story in one request (moment + per period:
  scene and age) and queues all photo jobs; limit `STORIES_PER_DAY` (default 3) new stories per rolling 24 h.
  `DELETE /stories/:id` deletes the frames and their files and keeps the `Story` row with `deletedAt`, so deleted
  stories still count towards the limit; queued photo jobs are canceled, a photo being made blocks the deletion
  (409 `GENERATION_IN_PROGRESS`). `GET /story` returns `stories` (newest first) and `storiesLeft`.
- Photo generation: `POST /stories` and `POST /moments/:id/regenerate` (optional `sceneId` and `targetAge`) enqueue
  PHOTO jobs; limit `GENERATIONS_PER_PERIOD_PER_DAY` (default 3) per frame in a rolling 24 h window; retries with
  backoff up to `GENERATION_MAX_ATTEMPTS`; global provider throttle `AI_REQUESTS_PER_MINUTE` in Valkey (one slot per
  face check and per AI job, taken only after a job is claimed, so an idle worker uses none; films need no slot;
  fails open without Valkey; a 429 from the provider pauses AI work in that process for 30 s). A job that failed
  because of the provider (`RATE_LIMITED`, `PROVIDER_UNAVAILABLE`) or a lost worker (`WORKER_LOST`) does not use one
  of the user's tries (`FREE_FAILURE_CODES`); a timeout does, since the call may have been billed. Timed-out Gemini
  calls are aborted (the provider may still bill them); storage calls time out after 60 s without data.
  Server-wide brakes (decided 2026-12-09): `AI_DAILY_CAP` (AI jobs per rolling 24 h) and `AI_DAILY_BUDGET_USD` (metered
  cost of the day, face checks included) are checked again under one server-wide lock in the transaction that queues
  the jobs (`aiCapReachedInTx`); with the budget spent the worker starts no AI job until the next day (films go on).
  Users see `AI_DAILY_CAP_REACHED`. Both are 0 (off) by default.
  A failed regenerate keeps the previous photo (the error is still shown); a model refusal is reported as
  `GENERATION_BLOCKED`. Prompts are built server-side from `Scene.aiPrompt` (`buildPhotoPrompt`); users never
  write prompts. Scene prompts are brand-free: past moments are set in their calendar year (period look),
  companions match the target age, no third-party brands, neutral local text (e.g. a birthday banner) is
  allowed. The Smoki package appears only when `PRODUCT_REFERENCE_IMAGE` (real packshot) is configured.
  Prompts follow the client's visual direction (V2 step 2b): one action and exactly one gag, candid not posed, the
  ritual of the moment, natural hands (four fingers and a thumb), exactly one package at its real size. Look per period:
  Juče = family-album photo of that year (never sepia, never a costume), Danas = editorial with a dynamic composition,
  Jednog dana = imaginative but warm future shown in setting and technology, dignified ageing.
- Quality check after every solo photo (`PHOTO_QA_CHECK`, default on; `checkQuality` on `GEMINI_CHECK_MODEL`):
  likeness (against the aged portrait for Juče, today's photo otherwise), age, hands, duplicate packages, missing or
  wrong package. A failed photo is made once more in the same job (no extra user limit) and the better candidate is kept
  (`qualityVerdict`, `isBetterCandidate`). With the check off, Juče keeps the strict portrait likeness rule.
- Past moments ("Juče") use two steps, chosen in the likeness experiment (variant E, `poc:photos --variants`):
  1) `AgedPortrait`: a neutral portrait at the target age, made once per source photo and age (stored as
  `AGED_PORTRAIT`, reused for every scene and regeneration); 2) the scene with that portrait as the first reference
  and today's photo second, plus stable `faceTraits` (described once per source photo), close framing and a calm
  expression (cheering allowed for SPORT_CHEERING, face visible). A strict likeness check against the portrait
  regenerates once when the score is <= 4 (same job, no extra user limit); with `PHOTO_QA_CHECK` this is part of the
  quality check. "Danas" and "Sutra" stay single-step.
- Image model: `gemini-nano-banana-2.1` on Vertex AI, location `global` (Nano Banana 2 /
  `gemini-3.1-flash-image` is being retired). Proof-of-concept runner: `npm run poc:photos -w @sffl/backend`.
- Every stored file is a `MediaAsset` row pointing to a private storage key (source photo,
  generated photo, video, final film). One `Moment` per story per life period.
- `GenerationJob` is the queue table (status + runAfter + lock) and the source for limits/cost analytics.
- Scene copy: `SceneTranslation` per locale; missing locales fall back to Serbian.
- Users can delete their account and all photos/generated media.
- Parent link (option b, 2026-10-14): minors above the consent age (e.g. 15–17 in Serbia) may name a parent on
  "Moj nalog" (`POST/DELETE /me/parent-link`); it reuses `GuardianConsent` (no migration) and the parent confirms on
  `/guardian-consent` (copy depends on `purpose`). A confirmed parent with that email may share photos with them.
  When the link ends (removed, replaced or "Nisam ja"), the teenager and that parent are separated on shared photos
  (`separateFromParent`: the one who joined leaves, the photo is made again).
- Emails share one branded layout (`renderEmail`): the official Smoki logo (`frontend/public/email/smoki-logo.png`,
  default `APP_URL/email/smoki-logo.png`, override with `EMAIL_LOGO_URL`),
  "Friend for a Lifetime", button plus plain-link fallback, campaign and "automatic message" footer.
- Ages (V2, agreed 2026-11-30, replaces the app-picked ages of 2026-10-14): the app proposes an age
  (`proposeFrameAge`: random among the ages that have a scene of the moment; Jednog dana at most current + 30) and the
  user changes it with − / + within the period range (Juče 6–12 and at most current − 5, Danas fixed, Jednog dana
  current + 10 to 90). A scene that does not fit the chosen age is swapped for the first scene of the same moment
  that does. The API checks every frame (`checkMomentChoice`). "Napravi ponovo" keeps the age; another scene keeps it
  when it fits; a frame may be made again with another age (`regenerationAge`).
- The real Smoki package is in every scene when `backend/assets/smoki-pakovanje.webp` exists
  (`PRODUCT_REFERENCE_IMAGE`); placement per scene, shared with the group in shared photos. A missing file only turns
  the package off. Packaging per period (`getPackshotFor`): Juče uses the retro package
  (`PRODUCT_REFERENCE_IMAGE_PAST`, `assets/smoki-pakovanje-retro.webp`), Danas today's package as it is, Jednog dana
  an evolved design that keeps the red colour, logo and brand elements. Both packshots come from the client's V2
  prototype (agreed 2026-12-02; the retro one is a creative reference, its exact look in a given year is not
  confirmed).
- "Krug prijatelja" and films with friends (client document "Odnos i uključivanje prijatelja", 2026-12-09; replaces
  the shared moment below, which stays until its data may be removed): an invite connects two accounts for good
  (`Friendship`, one row per pair; `FriendInvite` by email, username or a one-time link, with the protections of the
  shared invites: email bound to the verified address, self check first, one answer for the person accepting
  `FRIEND_NOT_POSSIBLE`, a declined link stays open, limits and the age rule checked again under a lock). Accepting
  needs a verified email; at most `MAX_FRIENDS` (50 for now, raised from 20 on 2026-12-18) friends and open invites.
  Either friend may then start a film with friends: a `Story` with `group` and `StoryParticipant` rows (`POST /stories`
  with `friends`, up to `MAX_FILM_FRIENDS` = 4, 5 people in all; the app says "at most 4 friends in one scene", so it is
  not read as the size of the circle). Who started it is its author (only the author chooses people, moment, ages, makes
  frames again, removes friends or deletes it); the others view, download, share as a file or 9:16, and may leave. Every
  frame shows everyone (`processGroupPhotoJob`: PHOTO jobs of group stories, the shared-photo generation and checks);
  Juče and Jednog dana everyone the same age (`groupAgeRange`), Danas everyone their own (`GET /stories/group-options`
  gives the ranges and the Danas scenes that fit everyone). Rules (`modules/story/group.ts`, checked on create, on
  regenerate and again in the job): everyone ready for films (account, photo and the revocable `FRIENDS_AI` consent),
  friends with the author and, until the client decides, with each other (`MUTUAL_FRIENDS_REQUIRED`), and the age rule
  for every pair. `GROUP_STORIES_PER_DAY` (2) films with friends per author, apart from `STORIES_PER_DAY`. Someone who
  leaves, is removed, ends the friendship, loses a parent link or deletes the account disappears at once
  (`removeFromGroupStory`: photos and the videos showing them go, the frames are made again; without friends left the
  film is deleted). Films with friends are never public (`canSharePublicly`), their frames may go into everyone's master
  film, and everyone on one gets the "film ready" email (the friends a version naming the author). Novosti tell the
  friends on a film when it starts (`GROUP_FILM_STARTED`) and when its film is ready (`GROUP_FILM_READY`), and show
  friend invites (`FRIEND_INVITE`) and accepted invites (`FRIEND_CONNECTED`); a film with friends is listed on every
  person's Moja priča, Moji filmovi and Galerija. Open for the client (questions document): link forwarding, invite
  lifetime, blocking, the parent email when a child adds a friend, adding people after a film is made, 16:9 group
  frames.
- "Zajednički trenutak" (shared moment, `modules/shared`): unlocks when one story has a photo for all three periods
  and the user has a username (chosen at registration or on the account page). One per user: a period (Juče / Danas /
  Jednog dana), a scene of that period and, since V2 step 2c (2026-12-01), one age for everyone (visual direction):
  Danas keeps everyone's own age (`targetAge` null); for Juče and Jednog dana the owner picks the age with − / +
  (proposed like a story frame) and everyone is that age (`SharedMoment.targetAge`, `checkSharedChoice`). For Juče each
  person's aged portrait at that age is the reference. A friend for whom the age is impossible (Juče: at least 5 years
  younger than today; Jednog dana: at least 10 years older, up to 90) or outside the scene cannot join
  (`fitsSharedPhoto`, `INVITE_PERIOD_AGE`; the owner sees the reason next to the invite, `SharedInvite.problem`). Up to
  4 friends (5 people on the photo) invited by email, username or a one-time link (10 invites/day, link valid
  `INVITE_TTL_HOURS`, default 48; token in the request body, page `/invite?token=`). The link invite (`LINK`, decided
  2026-12-07) is shared by the owner through the phone's share sheet, WhatsApp, Viber, SMS or a copied link; it is
  shown once, the first account that accepts it joins, and the age rules are checked then, as for an email invite;
  declining it only takes it away for that person (it stays open for the group chat, decided 2026-12-09);
  the invite page has a branded link preview without names or faces. An email invite is answered (accept or
  decline) only from the account with the invited, verified address (`inviteLinkAnswer`, `INVITE_OTHER_ADDRESS`;
  decided 2026-12-07, before anyone with the link could join), and the invite page says which address it was sent to
  (masked); a username invite only by that account. The owner can remove a friend (`DELETE /shared/participants/:id`,
  participant ids only in the owner's view); the photo is made again without them, as when a friend leaves. Someone
  without an account is led back to the
  invite (decided 2026-12-07): the browser keeps the open invite (`lib/pending-invite.ts`, "Imaš poziv" notice in the
  app shell, also after Google sign-in), registration returns to it, the invite page lists the account steps still
  missing, and the verification link carries the invite (`&invite=`, only an open invite) for "Nazad na poziv". The
  invite link never verifies an address (a forwarded email or a Viber link says nothing about the mailbox). Each
  acceptance queues a
  `SHARED_PHOTO` job with everyone (owner reference first, per-person likeness check, group quality check with
  `PHOTO_QA_CHECK`: number of people, distinct faces, ages, hands, packaging; one extra candidate); the owner may
  regenerate 3×/24 h (`GenerationJob.manual`, counted per owner, so deleting and starting the shared moment again
  does not reset it). A group photo whose job is older than another started meanwhile is dropped (`SUPERSEDED`). Age rule: adults with adults, minors with minors; adult + minor only
  when the adult's email is the minor's confirmed guardian email; the scene must fit every age. Email invites check
  the age rule only on acceptance (never reveal whether an address has an account). The photo belongs to the owner
  and is visible to everyone on it; when someone leaves or deletes the account it is deleted and made again
  without them. Emails: invite, accepted, photo ready; the last two, and the invite page after accepting, lead to
  `/people`, where shared photos and group films are shown. Inclusion in the final film is still open.
  The group prompt asks for real interaction (not separate portraits), one gag and states the shared age. The AI
  group photo stays and gets a group film (phase 5, see Films).
- Films (phase 5, agreed 2026-12-01; `modules/films`, model `Film` + `FilmFrame`, job type `FILM`): montages of the
  generated photos, no AI video. Format and timing follow the V2 prototype: 16:9, 1280×720, 24 fps, H.264 MP4 with
  `+faststart`; 4.2 s per frame with a slow zoom and 0.45 s crossfades, caption (period, scene · age) above the
  player controls, closing card (Smoki logo, "I dalje meni savršeno.", "FRIEND FOR A LIFETIME"; 1.8 s, 3.2 s with
  the names for a group film). No music until the client sends a licensed track (`FILM_MUSIC_FILE`, optional).
  - Story film: made automatically once no frame of the story is pending, again when a frame changes; a failed
    frame is left out. Group film: the shared photo and the names of everyone on it, visible to all of them (their own
    photos stay private). Master film: 1–9 frames from the Galerija in the chosen order (own frames and shared photos
    the user is on), `MASTER_FILMS_PER_DAY` (default 5, deleted ones count; manual FILM jobs).
  - Privacy: when someone leaves a shared photo (or deletes the account) every film showing it loses its video at
    once and is made again; the person's own master films lose that frame. A deleted story removes its film and its
    frames from master films; a master film without frames is deleted. A newer render always wins over an older one.
  - Until a film exists, or if it failed (retry with `POST /films/:id/retry`), the app shows the in-app slideshow
    preview. `GET /media/:id` answers Range requests (206) for video playback and seeking, streamed from storage
    (only the requested bytes; HEAD reads nothing). Everyone on a group film may open its 9:16 version.
  - Endpoints: `POST /films/master`, `DELETE /films/:id` (master films), `POST /films/:id/retry`; films are part of
    `GET /story` (`stories[].film`, `shared.*.film`, `masterFilms`, `masterFilmsLeft`).
- Sharing (phase 7, agreed 2026-12-02; nothing is published by default):
  - "Podeli" shares the MP4 file through the phone's share sheet (Web Share API), as in the V2 prototype; where
    that is not possible the file is downloaded to share by hand.
  - 9:16 version (1080×1920, photo across the full width, caption above the area where social apps draw their
    buttons) for Instagram/TikTok stories, made on request (`POST /films/:id/vertical`, job `FILM_VERTICAL`) by the
    owner or anyone on a group film; it is removed and made again whenever the film changes.
  - Public link `/s/<token>` (`ShareLink`, `POST/DELETE /films/:id/share-link`): only for solo films of adults
    (`canSharePublicly`: story films, master films without shared photos; owner 18+), turned off by the owner at any
    time. The page plays the film without signing in (`GET /share/:token`, `GET /share/:token/video` with Range,
    view count), is not indexed (robots noindex, `x-robots-tag`) and invites to "Napravi svoju priču". Link
    previews always show the branded `frontend/public/share/og.png`, never a face.
- Novosti (phase 7, `GET /news`, `POST /news/seen`): invites, friends who joined, finished films (`Film.readyAt`),
  "Neko ti nedostaje?" once a story has all three frames and the user is on no shared photo, and campaign inspiration
  cards (`newsInspirations` in `@sffl/shared`, copy in the app messages by id; two cards modeled on the prototype until
  the client sends campaign content). Items newer than `User.newsSeenAt` are unread (badge in the header); opening
  Novosti marks them read.
- Emails (phase 7): "Tvoj film je spreman" once per story film after its first render (service message,
  `Film.notifiedAt`). Reminder emails ("Napravi priču", "Novi momenat", "Pozovi prijatelja") only with an active
  marketing consent and a verified email, only during the campaign (`CAMPAIGN_START`..`CAMPAIGN_END`, UTC dates,
  `REMINDERS_ENABLED`), at most 3 per user, a week apart, never within a week of the user's last story;
  "Napravi priču" and "Pozovi prijatelja" once each (`chooseReminder`, `ReminderLog`, worker every
  `REMINDER_INTERVAL_MINUTES`). Every reminder has a one-click unsubscribe (`UNSUBSCRIBE` auth token; footer link to
  `/unsubscribe` and `List-Unsubscribe` + `List-Unsubscribe-Post` headers to `POST /reminders/unsubscribe`), which
  revokes the marketing consent.
- Admin + analytics (phase 8, agreed 2026-12-02): internal tool for our team only; the client gets the numbers as
  Excel or PDF files that we send, the same report including the AI costs (agreed 2026-12-02). Only aggregated
  numbers, never single users.
  - Access: `/admin` (frontend, noindex) and `GET /admin/report`, `/admin/report.xlsx`, `/admin/report.pdf`
    (`modules/admin`, `?from=&to=` calendar days, default the last 30, at most 366) only for verified, active accounts
    in `ADMIN_EMAILS`; everyone else gets 404. Restricting it further by IP or Cloudflare is decided later.
  - Data: `DailyStat` counters (day in `STATS_TIME_ZONE`, default Europe/Belgrade; metric + dimension, `recordStat`
    in `lib/stats.ts`, never throws, called after the change is saved). They keep deleted accounts and start with the
    deploy of phase 8 (no backfill). Metrics: registrations (market), verifications, deletions, uploads and rejections
    (reason), stories (moment), photos generated (period) / failed (code) / made again (SAME, SCENE, OTHER_AGE), quality
    problems of the first candidate and second candidates, photo processing time, limits reached (code), shared
    moments, invites, shared photos, films (kind), 9:16 versions, master films, public links and views, film emails,
    reminders (kind), unsubscribes, AI cost (job type, UPLOAD for the face check).
  - Funnel, languages and age groups come from the users registered in the range whose account still exists (distinct
    users per step: verified, photo, story, AI photo, complete story, film, shared photo, public link).
  - AI cost: every Gemini call adds `usageMetadata` tokens × `AI_PRICE_*` (USD per million tokens; defaults from the
    public price list, to be confirmed against the billing) to a cost meter (`lib/cost-meter.ts`, AsyncLocalStorage);
    the worker adds each run's total to `GenerationJob.costMicroUsd` and to the statistics. Photo jobs also store
    `qaPassed`, `qaProblems` and `candidates`.
  - One report object (`buildAdminReport`, types and Serbian labels in `@sffl/shared` `contracts/admin.ts`) feeds the
    page, the Excel file (exceljs: Pregled, Po danima, Funnel, Raspodela, Troškovi) and the A4 PDF (pdfkit with the
    bundled Nunito, for printing or downloading). The page can also be printed.
- V2 prototype decisions (2026-11-30):
  - Smoki moments replace territories as the user's choice. Since step 2b every moment has its own scenes
    (`momentScenes`); "Iznenadi me" picks one moment at random for all three periods (`pickSurpriseMoment`), the story
    keeps SURPRISE and "Zameni kadar" stays within the moment of the frame's scene (`frameMoment`). The API refuses a
    scene of another period, or of another moment unless the story is SURPRISE (`sceneFitsFrame`).
  - Master film: the user picks 1–9 frames (solo and shared) in the Galerija, in order; it replaces the automatic
    final film after three periods.
  - Videos and films are montages of generated photos (ffmpeg in the worker); there is no AI video.
  - Placeholder illustrations from the prototype (fictional people) live in `frontend/public/placeholders/` and are
    only shown as examples, never as the user's result.
  - Image prompts and checks follow the client's "Smoki – vizuelna direkcija" (SharePoint): one action and one
    visual gag per frame, past = childhood memory in the look of a family photo of that era, imaginative but warm
    future, packaging per period (old / current / evolved), everyone the same age in shared photos, continuity across
    the three periods, a quality check for likeness, hands and duplicate products (done in steps 2b and 2c).
- Client design (Figma "SMOKI PREZENTOVANJE", 2026-12-17): applied screen by screen as the client's selections arrive,
  UI only. The flow stays as built (the design's flow is still being worked on), so what only the design has (tabs for
  visitors, levels and cards, unlocking scenes, new moments) is not built. The frames are 390 px wide; tablet and
  desktop are our adaptation.
  - Tokens in `globals.css`: `--red` #de211f, `--gold` #ffc32a (yellow buttons), `--yellow` #ffcd4d (text on red),
    `--ink-soft` #695347, `--line` #e5d6c5, `--nav` #fffdf9; titles `--font-heading`, buttons Nunito Black, text Roboto.
  - Titles: the design uses "Bebas Neue Rounded", a font we have no file or web license for; "Bebas Neue" (OFL) stands
    in. With the real file, put it first in `--font-heading` and take back the baseline corrections (comments in
    `home.module.css` and `landing-art.module.css`). Neither has Cyrillic, so Macedonian titles fall back to Nunito.
  - Done: landing page (01.01; `page.tsx`, `components/landing-art.tsx` with the design's own coordinates scaled by
    `--u`, images in `public/landing/`, IBM Plex loaded only there), tab bar, buttons, page titles.
  - Done: choice of a moment (01.04, selected state 01.05; `components/moment-picker.tsx`, pictures in `public/moments/`,
    `lib/moment-art.ts`). Still one moment per story, so the numbers 1–3, the faded moments and "Otključaj nove scene"
    are not built; the tiles say "Uz Film" (`story.momentTiles`), everywhere else a moment keeps its name ("Filmsko
    veče"). The steps count what is left: 2/3 with a photo, 1/3 without one (the photo step is then 2/3).
  - Done: proposal (01.06; `story/plan/plan-card.tsx`, `plan-extras.tsx`). The arrows around the year change the age (year
    and age move together, `momentYear` in `@sffl/shared`, the same year as in the prompt; Danas has none), the arrows
    around the object change the scene ("Zameni kadar"). Ours, not in the design: period, scene title and text under
    each card. "Zameni fotografiju" uploads another photo on the spot (the design's X is a replace icon, a photo cannot
    be removed). "Uključi prijatelja" leads to `/story/together` and back; without friends on the film it says
    whether the user has no friends ("Trenutno nemaš dodate prijatelje.", the design's text) or has chosen none. The
    design has no ball without a background, so "Uz Navijanje" shows its red tile until the designer sends one.
  - Done: photo step (01.02, 01.03; `components/photo-picker.tsx`, shared with the registration), header with the logo in
    the middle (`brand-logo.tsx`; the design has the news badge on the account icon, the bell stays because Novosti and
    Nalog are two screens), form fields and checkboxes, sign-in and registration without the card, `LegalFooter` (names
    of the legal texts as plain text until the client sends them). The design's "Pol", consent texts and "Sačuvaj na
    uređaju" are not used; our own fields stay. "Pogledaj primer" is gone from the landing page (2026-12-17).
  - Done: processing (01.07; `story/result/progress.tsx`): red over the whole width while photos are made; the three
    taking-turns lines are decoration, the tiles under them show the real state of every frame (dots, photo, "Nije
    uspelo" with the reason). A frame made again in a story that has its film keeps the story on the screen, with the
    dots over that frame. The dots (`components/smoki-loader.tsx`) are drawn as SVG after the design's GIF (sharp on
    every screen, 12 positions, 1.6 s a turn).
  - Done: home (01.08 while a story is made, 01.09 when it is ready; `story/story-home.tsx`). `/story` without stories is
    the choice of a moment (01.04); with stories the one being made, otherwise the newest, is on top (`storyState`,
    `featuredStory` in `lib/story-view.ts`: READY, MAKING, PHOTOS, FAILED), then friends, its three frames, the three
    newest stories, and the choice of a moment as the last section (`/story#novi-momenat`, `newStoryHref`), where the
    design has "Otključaj nove scene". Not built: the three tickets (cards, master card, level), unlocking scenes, the
    "new" badge on Moje priče (we do not record what was seen). "Zdravo, <username>" instead of "Dobrodošla Ivana" (we
    ask for no name and no gender). Frames carry their year (`frameYear`); a film made by a friend shows the period
    instead, because the years would give away the friend's age.
  - Done: friends as in 01.08/01.09 (`people/friend-cards.tsx`, on home, on `/people` and on the story): the red card
    "<name> te zove" with DA / NE (an invite is a friendship, so the text is ours), otherwise "Neko ti nedostaje?", and
    "Tvoji prijatelji 2 / 50" with the first four places. Friends are shown by their initial (their photos are private),
    open invites are pale. A link invite is listed as soon as the link is made, so it says "još nije prihvaćen" (never
    sent or waiting: we do not know whether it was sent) and has no place on the card.
  - Done: films start behind their picture with "Pusti film" (`FilmPlayer`), "Preuzmi" and "Podeli" are one row
    (`FilmButtons`) everywhere.
- Frontend (V2): `AppShell` with a bottom tab bar on phones (Moja priča / Moji ljudi / Moji filmovi /
  Galerija) and the same tabs in the header on desktop, plus Novosti and Nalog. Screens: `/` (landing), `/example`,
  `/story` (the newest story, friends, gallery and stories; the moment picker, alone until the first story), `/story/photo`, `/story/plan?moment=` (scene and age per period,
  one request), `/story/result?story=` (progress, then a slideshow preview until the film exists; delete story),
  `/story/frame/[period]?story=` (make again, "Zameni kadar", another age), `/people`, `/films`, `/gallery`, `/news`,
  `/account`, `/story/together?with=&moment=` (friends and moment of a film with friends; the plan is `/story/plan?moment=&with=`).
  Without `?story=` the newest story is shown. `error.tsx`, `global-error.tsx` and `not-found.tsx` show
  the app's own messages. A failed background refresh keeps the screen and its data; only a first load that fails
  shows the error with "Pokušaj ponovo". Queries retry only network and server errors (twice). While something is
  made the app polls the small `GET /story/status` (pending jobs and a version, one query; every 3 s, every 10 s after
  the first minute) and loads `GET /story` again only when the version changes. Pages opened with a token are noindex;
  signing out forgets an invite kept in the browser.
- Responsive rules (check of 2026-12-18: every screen at 320–1920 px, phones on their side, text at 125 %; Chrome and
  WebKit, Safari's engine, as an iPhone; real phones are tested by QA, section 19 of the QA plan): `--page-gutter` and
  the tab bar keep out of the iPhone notch (`env(safe-area-inset-*)`, the page uses `viewport-fit=cover`); a phone on
  its side (height up to 500 px) gets a header that scrolls away and a one-row tab bar; text fields are at least 16 px
  (smaller ones make Safari zoom in); names and masked emails wrap (`overflow-wrap: anywhere` with `min-width: 0` on
  flex items), never widen the page.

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
- Email on the dev server (2026-12-06): with a real `SMTP_HOST`, only recipients on `SMTP_ALLOWED_RECIPIENTS`
  (addresses with their plus tags, or `@domain`) get real email; everyone else's goes to Mailpit (`SMTP_CATCH_HOST`,
  `lib/mail-routing.ts`), so the public dev server never mails strangers. An empty list sends everything (production).
- Push to `main` → CI → `deploy.yml` (rsync + docker compose on the server). Details in `deploy/README.md`.
- Every backend setting that may change on the server is listed in `x-backend-env` of `deploy/docker-compose.prod.yml`
  (same defaults as `env.ts`): a value in `/opt/sffl/.env.production` reaches the containers only through that list.
  Container logs are rotated (json-file, 5 × 20 MB per service). Memory limits for the 4 GB dev server: worker
  1.5 GB, API 768 MB, frontend 512 MB (production values after the load test).
- Until real monitoring: the API emails `ADMIN_EMAILS` (each kind at most once an hour, `modules/admin/alerts.ts`)
  when a job waits more than 10 minutes, the worker has not reported for 3 minutes (Valkey key, every minute) or at
  least 5 jobs (30 %) failed in 15 minutes.
- Open for phase 9 (production readiness review of 2026-12-09): database and storage backups with a tested restore,
  images built in CI with a rollback path, real monitoring (errors, uptime, disk) and the load test.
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
   V2 step 2 (plan approved 2026-12-01), in three parts:
   - 2a — story model (several stories per user, all three frames in one request, "Zameni kadar"), user-chosen ages,
     `STORIES_PER_DAY` (3). (done)
   - 2b — moment-based catalog of 36 scenes (4 moments × 3 periods × 3; drafted by us, reviewed by the client),
     prompts per the visual direction, packaging per period, QA check after every photo (`PHOTO_QA_CHECK`, on). (done;
     the scenes still need a run on the real model with `poc:photos` and the client's review)
   - 2c — shared moment with up to 4 friends, everyone the same age, group quality check. The group film moves to
     phase 5. (done)
5. Video pipeline — montage job that edits a video from the generated scene photos (no AI video),
   queue/status, fallback on failure. (done 2026-12-01, together with phase 6: story, group and master films)
6. "Moji filmovi" — film library, Galerija and the master film (1–9 chosen frames) montage job. (done in phase 5;
   sharing follows in phase 7)
7. Sharing + return — export, share links/landing for friends, Novosti and meaningful reminders. (done 2026-12-02:
   file share, 9:16 version, public link and page, Novosti with read state, film and reminder emails)
8. Admin + analytics — success rate, limits, cost per generation, funnel. (done 2026-12-02: daily counters, AI cost
   meter, `/admin` for our team, Excel and PDF reports for the client)
9. Deployment — dev server on Hetzner with automatic deploy from `main` (see `deploy/README.md`);
   production infrastructure and load test before the 2027-01-01 launch.

## Open Decisions (from the proposal)
- Film length and format: decided 2026-12-01 as in the V2 prototype (16:9, 4.2 s per frame, story film about 14 s,
  master film up to about 40 s); a vertical 9:16 version for social stories may follow with sharing (phase 7).
- Licensed music for the films (`FILM_MUSIC_FILE`); silent until the client sends a track.
- Confirmation of the retro package for Juče (the prototype's creative reference is used since 2026-12-02).
- AI provider for production (recommended: Gemini on Vertex AI); fallback rules.
- Minimum user age, consents, other people in frame, moderation, retention and deletion.
- Final translations, timezone for campaign start/end (reminders use UTC dates until decided), server/storage capacity.
- Campaign content for Novosti and the final copy of the reminder emails (drafts by us).
