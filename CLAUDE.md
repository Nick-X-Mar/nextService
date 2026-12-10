# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

NextService is a Greek car service marketplace web app connecting vehicle owners (clients) with garages (professionals). Clients submit service requests with vehicle details and photos; garages view, chat, and provide offers. It also has a full internal **admin panel**, **Stripe deposits + wallet**, **SES email notifications**, and **analytics/observability** (funnel events, performance metrics, error grouping).

Stack: Next.js 15 App Router, TypeScript, Tailwind CSS, AWS DynamoDB, S3, AppSync Events (real-time WebSocket), SES, Stripe. Infrastructure is AWS CDK (Python) in `infra/`; hosting is AWS Amplify (WEB_COMPUTE / SSR).

## Commands

- `npm run dev` — Next.js dev server on :3000
- `npm run services` — DynamoDB Local (:8000) + DynamoDB Admin UI (:8001) + AppSync mock (:3002)
- `npm run dev:all` — `services` + dev server in one command
- `npm run dev:full` — DynamoDB + AppSync mock + dev server
- `npm run dynamodb` — DynamoDB Local + Admin UI only
- `npm run mock-appsync` — AppSync WebSocket mock only (`local-appsync-server.js`)
- `npm run build` — production build
- `npm run lint` — ESLint (flat config, `eslint.config.mjs`)
- `npm run test:e2e` / `npm run test:e2e:ui` — Playwright E2E suite (`e2e/`, needs the app + local services running)
- `npx playwright test e2e/chat.spec.ts` — one spec; add `-g "<title>"` for one test, `--project=firefox` for another engine

Seed / maintenance scripts (run against local DynamoDB by default):
- `npx tsx scripts/seed-admin.ts` — create the admin user (`admin@nextservice.gr` / `admin123` defaults)
- `npx tsx scripts/seed-hot-deals.ts` — seed landing-page hot deals
- `npx tsx scripts/fix-seo-slugs.ts` — backfill SEO slugs
- `npx tsx scripts/fix-hot-deal-categories.ts [--apply]` — move hot deals still on the legacy `service`/`fanopeia` categories to the request-form category `src/data/offers.json` gives their slug (dry run without `--apply`; prefix `DYNAMODB_ENDPOINT=http://localhost:8000` for local, otherwise AWS via the project `.aws/`). A hot deal's `category` must be one of `REQUEST_CATEGORIES` (`src/utils/categoryLabels.ts`) — "Πάρε Προσφορά" hands it to the form unchanged.
- `npx tsx scripts/build-price-examples.ts [--report] [--dump]` — rebuild `src/data/price-examples.json` from the two offers spreadsheets at repo root (`NextService - Προσφορές Last.csv`, structured columns; `NextService - Φύλλο37.csv`, one free-text cell per car). Both are read, parsed and deduped on phone + category; no DynamoDB involved. The CSVs are not in git, and the script throws if a default one is missing — pass the paths you have as positional args instead.
- `npx tsx scripts/validate-price-lookup.ts` — leave-one-out accuracy check of the price lookup
- `npx tsx scripts/backfill-metric-ttl.ts [--apply]` — give every PerformanceMetrics row the `expiresAt` the retention allows (rows written before the table had TTL, or under a longer retention; it never extends one; dry run without `--apply`; staging by default, `REGION=eu-south-1` for production)
- `npx tsx scripts/fetch-icon-font.ts` — re-download the self-hosted Material Symbols subset (`src/app/fonts/`) after adding a name to `ICON_NAMES` (`src/lib/icons.ts`); `e2e/icons.spec.ts` fails until it matches

Node 24 (`.nvmrc`; the Amplify build runs `nvm install` from it, and the SSR runtime follows the build's major; the Lambdas are `NODEJS_24_X`). Java is required for DynamoDB Local.

### Local ports

| Service | URL |
|---|---|
| Next.js app | http://localhost:3000 |
| DynamoDB Local | http://localhost:8000 |
| DynamoDB Admin UI | http://localhost:8001 |
| AppSync mock (WS) | ws://localhost:3002/graphql (health: `/health`) |

Testing: Playwright E2E only (`e2e/*.spec.ts`). There is no unit-test framework — do not add unit test files; extend the existing E2E specs instead.
- Serial (`workers: 1`) against `http://localhost:3000`. Chromium (desktop) runs every spec except `*.mobile.spec.ts`; Firefox and WebKit run only `*cross-browser.spec.ts`; `mobile-iphone` (WebKit) and `mobile-android` (360px Chromium) run only `*.mobile.spec.ts` — `npx playwright test --project=mobile-iphone --project=mobile-android`.
- ~95% of clients are on a phone. A layout change is not done until it passes the mobile projects: no sideways scroll at 360px, nothing interactive under the `BottomNav` (`h-16`, solid `bg-surface`, `z-50` — a fixed bar on a page with the nav sits at `bottom-16 md:bottom-0`, and `--app-bottom-nav-h` in `globals.css` follows it; a sheet goes above it, `Modal` is `z-[60]`), page sub-headers stick at `top-16` under the `TopHeader`. Fields are kept ≥16px on touch screens by a rule in `globals.css` (iOS zooms into anything smaller).
- The suite registers a fresh client per run but signs in as a fixed, pre-existing garage (`TEST_GARAGE` in `e2e/helpers.ts`), which must exist in your local DynamoDB.
- For states the API rightly refuses to create (e.g. an appointment in the past), `e2e/dynamo-helpers.ts` writes to DynamoDB Local directly. Extend that; never add a test backdoor to production routes.

## Architecture

### Backend (API Routes)

~95 Route Handlers in `src/app/api/`, talking to DynamoDB / S3 / SES / Stripe directly:
- `auth/` — client & garage login, registration, forgot/reset password, `me`
- `service-request/`, `requests/` — request creation, detail, cancel, accept-offer, `complete`, `review`
- `notifications/summary`, `notifications/seen` — unread counts + the server-computed alert list (see Job completion & alerts)
- `realtime/token` — short-lived AppSync token for the browser
- `offers/` — garage offers, client availability
- `chat/` — messages, per-request garage threads, mark-read
- `upload-photos/` — S3 photo uploads (the old free-prefix `upload/` route was deleted)
- `garage/`, `clients/`, `vehicles/` — entity CRUD
- `garage/declines` (a garage says it cannot take a request), `garage/payments` (its Πληρωμές tab: GET the books, POST a payment to NextService), `requests/jobs` + `requests/[id]/confirm` (the client's Πληρωμές page and its word on a closed job) — see Payments tab below
- `payments/`, `wallet/`, `webhooks/stripe` — Stripe deposits, saved cards, wallet balance/transactions
- `price-estimation/`, `hot-deals/`, `track/` — public endpoints. Price estimation is a strict lookup over past quotes, not a formula. The quotes are the spreadsheets' (`src/data/price-examples.json`) plus **every offer garages send on the platform**, accepted or not (`platformExamples.ts`, cached 10 min, invalidated on the instance that writes an offer, same outlier bounds as the build script); all of them net of VAT. It answers only when the same car is already in the data (`src/lib/price-lookup.ts`) — same category, brand and model, model year ±1, same fuel, engine cc ±150 and same turbo/4x4 (that engine gate is skipped for bodywork, where the form never collects those) — and returns the lowest of those past prices, shown as "Εκτιμώμενο κόστος από X€". No match ⇒ `estimation: null` and the UI shows nothing. Leave-one-out coverage is ~20%, so most requests legitimately get no estimate.
- `account/export`, `account/delete` — GDPR. **Nothing is ever hard-deleted.** "Διαγραφή λογαριασμού" closes and *anonymizes* the account (product rule): the row keeps an allowlist of fields (a garage keeps επωνυμία/ΑΦΜ/ΔΟΥ/διεύθυνση for invoicing; a client keeps nothing personal), vehicles keep make/model only, request descriptions and photos, the client's chat text/photos/name and the άδεια are removed (S3 objects deleted), pending requests are cancelled and pending offers withdrawn, and the job history, amounts, commissions and ratings stay. Refused with 409 `UPCOMING_APPOINTMENT` while a booking has not started. `anonymizedAt` marks the row; `/api/auth/me`, request filing and garage activation treat it as gone.
- `admin/**` — the whole admin surface (users, requests, payments, commissions, emails, errors, funnel, performance, hot-deals, custom vehicles, **content**, **reviews**, settings, tests). `admin/requests/list` reads every request in the date range, joins client/vehicle/offers/chat/declines and takes the filters, counts and page from that one result (filters span the join, which DynamoDB cannot do); `/admin/requests` keeps its filters in the URL, so a dashboard card can link straight to a view. `admin/requests/[id]` returns everything on a request: all the car's and client's fields, every offer, each garage's chat thread and the declines — the admin sees what both sides typed, unlike the winner-only garage views. Both also carry `waiting`, who the request waits on and why, so the admin knows whom to call: `requestWaiting()` (`src/utils/requestWaiting.ts`) derives it from the offers, the chat and the dates. It is never stored, so it cannot go stale; a new situation is a new branch there.

Most routes are wrapped in `withMetrics(...)` (`src/utils/withMetrics.ts`) which records latency/status into the `PerformanceMetrics` table, awaited before the response like every side effect (a write left in flight when Amplify freezes the function goes out on thaw with an expired signature).

**Logging is structured and ours** (`src/utils/logger.ts`). On a deployed server `src/instrumentation.ts` turns every `console.warn`/`console.error` into one JSON entry (`level`, `stage` = `production`/`staging`, `endpoint`, `method`, `error{name,code,stack}`…) — Node's own process warnings (`(node:N) …Warning:`, printed through `console.error`) ship as `warn`, since the error alarm fires on a single `error` and the app writes warnings and errors straight to `/nextservice/app` with `PutLogEvents` — production's Amplify SSR output never reached CloudWatch in any region, so we don't rely on it. `withMetrics` attaches the route to every entry it logs and awaits `flushLogs()` before responding (Amplify freezes the function after); uncaught errors go through `onRequestError`. A local server (`STAGE === 'local'`, `src/lib/site-url.ts`) never ships. Use `log.warn/error(msg, fields)` for anything worth filtering on. **Technical logs are kept 30 days, as the privacy policy promises**: every log group carries `LOG_RETENTION` (`infra/stacks/log_retention.py`; a new Lambda gets `expire_lambda_logs(fn)`, since Lambda makes its group with no retention), and PerformanceMetrics rows carry a 30-day `expiresAt`. Change the policy text with them. `/admin/errors` (`src/utils/errorGroups.ts`) reads that group with a JSON filter plus the Lambdas' groups, by level and stage, and the Monitoring stack's alarms count `{ $.level = "error" }`.

### Auth

`src/middleware.ts` guards `/api/*` and `/admin/*`:
- Client/garage: `auth-token` httpOnly JWT cookie (`jose`, HS256, `JWT_SECRET`), sliding expiry (`SESSION_EXPIRY`, default 2d).
- Admin: completely separate JWT cookie + `ADMIN_JWT_SECRET` (`src/utils/adminAuth.ts`).
- Public API prefixes: `/api/auth/`, `/api/webhooks/`, `/api/price-estimation`, `/api/service-request`, `/api/hot-deals`, `/api/track`. Also unauthenticated: `GET /api/garage/garage-<id>` (public profile) and `/api/photos/*`.
- Identity reaches route handlers only as the `x-user-id` / `x-user-type` headers (`x-admin-*` for admin), which `requireAuth`/`getAuth` trust completely. The middleware strips any incoming copies before setting the verified ones, including on public routes. Keep it that way: no route may read identity from anywhere else.
- Pages are guarded server-side from the cookie (`PROTECTED_PAGES`: `/garage-dashboard` → garage; `/requests`, `/profile` → client), never from the localStorage auth state. Adding a protected page means updating that list **and** the `matcher` at the bottom of the file.
- **Pending garages hold a valid garage JWT** (login issues one so they can see their pending screen). Any route that exposes client data or acts on the marketplace must use `requireActiveGarage()` (`src/utils/requireAuth.ts`, checks `isActive === true` with a 30s cache; 403 `code: 'GARAGE_INACTIVE'`), not `requireGarage()`. Only the admin activate/deactivate routes write `isActive`, and they call `invalidateGarageActive()`.
- **A guest (Clients row with no email/password) is never signed into an existing account by email alone.** `register-from-requests` completes a guest's own registration; if the email is taken, the guest either proves the password (`…/merge-with-password`) or confirms a single-use, hashed, 1-hour link (`…/send-confirmation` → `/confirm-account/` → `POST /api/auth/confirm-account`). The merge leaves the guest row as a `mergedInto` tombstone; the waiting tab polls `…/status`. Never mint a session from a body-supplied id or email.
- **A client who signs up through the request form has their mobile as their password** (product rule): the form asks for email + mobile only, and `service-request` stores the hash of the national number (`nationalNumber()`, `6912345678`). Client password checks go through `verifyAccountPassword()` (`src/utils/passwordService.ts`), which also accepts that number typed with spaces, `+30` or `0030`; admin logins use plain `verifyPassword()`.
- Never take identity, ownership, status or amounts from a request body — read them from the JWT headers and the stored rows.
- **Client PII is winner-only (product rule).** While a request is pending, garages get the quoting view only: category, description, photos, the car (make/model/year/fuel/engine/turbo/4x4, VIN and engine number, since parts are priced by them, colour and name), the client's first name, the estimate, and on the request detail the άδεια photo. The άδεια shows the owner's name, address and plate, so it goes to quoting garages only while the request is `pending` (afterwards only the winner) and the Όροι/Πολιτική Απορρήτου say so. Surname, phone, email and plate go only to the garage that won (`appointment`/`in-progress`/`completed`; `cancelled` is not won), from acceptance on. This covers REST, chat `senderName`, emails to garages, real-time payloads and GDPR exports. The reverse holds for a garage's location: clients see its `municipality` (Δήμος) in offers, never the street address. Use `src/utils/garageClientView.ts` (`resolveWinningGarageId`, `garageClientView`, `quotingFirstName`) and `redactClientNames` in `chatService.ts` — never spread a raw Clients/Vehicles row into a garage response, and keep names out of `EventLogs` metadata. `/api/clients/*` is owner-only.
- The sliding session re-issues the cookie only once the token is at least min(1h, `SESSION_EXPIRY`/2) old — not on every request.
- **The installed app keeps its user signed in (product rule):** a token with `app: true` slides over `APP_SESSION_EXPIRY` (3 days, `src/utils/auth.ts`) instead of `SESSION_EXPIRY`, and the middleware's refresh keeps the claim. Only `POST /api/auth/app-session` sets it, on the session already in the cookie; `PwaManager` calls it whenever the site runs standalone with someone signed in. A browser tab keeps the short window (it may be a shared computer). On Android the app shares Chrome's cookies; on an iPhone it has its own, so people sign in once inside it.
- Every emailed link is built from `SITE_URL` (`src/lib/site-url.ts`); never `NEXT_PUBLIC_APP_URL` (CDK doesn't provision it). The Lambdas' `APP_URL` follows `site_url` in `infra/app.py`.

### Frontend (App Router Pages)

Pattern: `src/app/<page-name>/page.tsx` + a `components/` subfolder for page-specific components.

Key routes:
- `/` — public homepage; the component tree lives in `src/app/landing-page/LandingPage.tsx` (there is **no** `/landing-page` route). Its search (`HeroSection`) opens by itself after 800ms, without focusing the field (that would raise the keyboard over the list). Picking an option is a normal category; writing or dictating (`useSpeechInput`, the browser's own recognition in `el-GR`, so no mic button in Firefox and most in-app browsers; needs `microphone=(self)` in `Permissions-Policy`) files the text as the description under `OTHER_CATEGORY`, which asks for everything a mechanical job does and is not one of the pickers' categories.
- `/login`, `/forgot-password`, `/reset-password`
- `/car-details` → `/car-specifications` — multi-step vehicle + service request form (localStorage-persisted). The draft records its `owner`; identity fields (saved-car link, VIN, engine number, άδεια, `submissionId`) are dropped when another session opens it. Start a new request with `startNewRequest()` or link to `/car-details/?new=1`. Bodywork also goes through `/car-specifications` (`BodyWorkPhotosForm`).
- `/requests/[clientId]` — client requests, `details/[requestId]`, `chats/[requestId]`
- `/garage-dashboard/[garageId]` — garage portal + `offers/[requestId]`, `chats/`, `chats/appointments`, `chat/[requestId]`. The bare URL (no `?tab=`) is where every way in lands; while a client's message on an open request is unread (`openThreads` in the summary) it goes on to `chats/` instead of the feed, decided once per landing. Tests that want the feed open `?tab=requests` (the shared `TEST_GARAGE` always has unread chats).
- `/register-professional`, `/profile/[clientId]`, `/offer`, `/privacy`, `/terms`
- `/app/` — how to install the site as an app, per browser, plus the device's notifications switch (the link to share); `/app/open/` is the manifest's `start_url`, a route handler that redirects to the signed-in user's home
- `/admin/**` — dashboard, clients (`/admin/users`), garages (`/admin/garages/[garageId]` is the garage's whole record: details, rate, jobs, payments), requests, payments, commissions, emails, errors, funnel, performance, hot-deals, custom-vehicles, **content** (edit the public pages' copy), **reviews** (moderation), settings, tests

SEO: the old WordPress site's 76 sitemap URLs are each served as is or 308'd in one hop (`LEGACY_REDIRECTS` in `next.config.ts`, locked by `e2e/legacy-urls.spec.ts`; Greek paths must be matched percent-encoded). Search engines also hold old URLs that were never in the sitemap: the search page's copies of the taxonomy pages (`/search-page/offer_cat/<term>/`, `SEARCH_PAGE_REDIRECTS`) and the folders above real pages (`/offer/`, `/location/`, `/store/`); an old URL found in Search Console or a search result goes in the map and in the spec's `OUTSIDE_THE_SITEMAP`. The one exception, `/offer/aisthitires-parkarismatos/`, waits for a hot deal on that slug and 307s home from the offer route until then (`AWAITING_DEAL`). Offer page titles lead with the category's name (the generic job people search for), then the price; the car stays out of the title. Offer pages are ISR (`revalidate = 60`, rendered on first visit, never at build: `getAllOffers()` falls back to `offers.json` when the table can't be read), and every admin hot-deal write calls `revalidateOfferPages()`. **What a crawler reads must be what a visitor sees**: the homepage's jobs come from the server (`page.tsx` → `OffersSection initialOffers`), not from a fetch after load, and `/llms.txt` is a route (`src/app/llms.txt/route.ts`) that lists the same live deals, so neither goes stale when the admin edits one (`revalidateOfferPages()` covers both). `sitemap.ts`, `robots.ts`, `opengraph-image.tsx` (the OG routes read fonts/logo/artwork from `public/` on disk; Amplify's SSR bundle has no `public/`, so those files are listed in `outputFileTracingIncludes` in `next.config.ts` — add any new file an OG route reads there), canonical URLs from `src/lib/site-url.ts` (`SITE_URL`). `trailingSlash: true` is enabled — URLs without a trailing slash 308-redirect.

### Shared Code

- `src/components/` — reusable UI (Button, Modal, Input, Spinner, Switch, Checkbox, SegmentedControl, LoadMoreButton, …) plus `layout/` (AppShell, Sidebar, TopHeader, BottomNav, Footer) and `ui/` (Icon, badge). Always reuse instead of creating one-off equivalents.
- **Every photo opens in `PhotoViewer`** (`src/components/PhotoViewer.tsx`): over the page, swipe/drag or arrows and ←/→ between photos, pinch or double tap to zoom (garages read the πλαίσιο off the άδεια). Never link a photo with `target="_blank"`. It renders into `<body>` and stops clicks at its root, so it can open from inside a clickable card.
- `src/contexts/AuthContext.tsx` — auth state (client vs garage), persisted to localStorage
- `src/contexts/UserContext.tsx` — user-level state
- `src/contexts/NotificationsContext.tsx` — the one poller (30s) for unread counts + alerts, plus the garage's live new-request bell
- `src/lib/tables.ts` — `TABLES`, every DynamoDB table name declared once. Never write a table name as a string literal (app, scripts and E2E helpers all import it). `TABLE_PREFIX` prefixes every name, for a second isolated set of tables on one endpoint; CDK does not provision it, so it stays unset in AWS (the region separates the stages).
- `src/utils/dynamoService.ts` — DynamoDB client factory (local endpoint vs explicit creds vs `.aws/` profile vs IAM role)
- `src/utils/ensure*Table.ts` — create the newer tables in DynamoDB Local (in AWS they are CDK-owned and these only describe them)
- `src/utils/eventLogger.ts` — funnel events → `EventLogs` (365-day TTL). Browser-side funnel steps go through `track()` (`src/lib/track.ts`). Each field of the request form reports, once, when it first holds a value (`useFieldTracking`, `form_field_filled` with only `step`/`field`/`category`, which `/api/track` enforces); `/admin/funnel` shows them field by field against the visits that opened the step (`api/admin/funnel/fields`). The admin client funnel counts visitors, not clientIds, because most people fill the form in signed out. The visitor is keyed by `visitorKey()` (`src/utils/visitorKey.ts`): a server-side HMAC of IP + user agent + UTC day, also stamped on `service_request_submitted`. **This first-party funnel stores nothing in the browser.** Google Analytics (`src/lib/analytics.ts`, `AnalyticsConsent`) is separate: it runs only on `www.nextservice.gr` and only after the visitor accepts, and the footer's «Ρυθμίσεις cookies» withdraws it. The privacy policy promises exactly that, so never load anything of Google's before consent; a new tracker means a new consent and a change to the policy.
- `src/utils/performanceService.ts`, `withMetrics.ts` — API latency metrics
- `src/utils/errorFingerprint.ts`, `errorGroups.ts` — admin error grouping
- `src/utils/emailService.ts`, `src/lib/email-templates/` — SES emails. Every email (the Lambdas' two included) is one entry in `catalog.ts`: who gets it, when, its `{token}` fields and its shipped copy (subject/heading/body/button/note as plain text — blank line = paragraph, `**bold**`, a paragraph whose token is empty is dropped). The link is code; the copy is admin-editable on `/admin/emails/templates/` and stored as `email:<template>` rows in `SiteContent` (`src/lib/email-content.ts`), the catalog staying the fallback field by field. Reset deletes the row. A server whose `SITE_URL` is not the real domain (staging) prefixes every subject it sends with `[Staging] `, and the two Lambdas do the same from `APP_URL`: the admin's Gmail files NextService mail into Production/Staging by that tag, so keep it. EmailLogs stores the untagged subject. **Staging emails nobody but the admin** (product rule): its garages and clients are test accounts, some on real people's addresses, so `withheldOnStaging()` in `emailService.ts` (and its copy in both Lambdas, which get `ADMIN_EMAIL` from `infra/app.py`) logs every other recipient as `skipped`. The admin's address with a `+tag` still arrives, for testing a garage's or client's mail. Every new request also emails `ADMIN_EMAIL` (`admin_new_request`) with a link to `/admin/requests/<id>/`; an admin page opened signed out goes through `/admin/login/?next=…` and back.
- `src/utils/s3Service.ts`, `formStorage.ts`, `rateLimit.ts`, `requireAuth.ts`, `ttlCache.ts`, `requestBroadcast.ts`
- `src/lib/` — `appsync-service.ts` (browser socket), `appsync-publish.ts` (server-side HTTP publish — API routes never publish over the socket), `site-content.ts` + `content-validation.ts` (the page CMS), `commission-basis.ts`, `stripe-client.ts`, `stripe-server.ts`, `offers.ts`, `site-url.ts`
- `src/hooks/` — `useRealtimeRequests`, `useNewRequestNotifier`, `useToast` + `useConfirm` (context hooks over `ToastProvider` / `ConfirmProvider`, mounted once in the root layout; never `window.confirm()` or `alert()`)
- Real-time chat goes through `appSyncService` directly from the chat page components — there is no shared chat hook. (The old `websocket-service.ts` / `useRealtimeChat.ts` pair was deleted; it subscribed to a `chat-{id}-{garageId}` channel the API no longer publishes.)
- **Real-time is an enhancement, never the delivery mechanism.** Both chat pages render a sent message from the POST response and de-dupe the echo on `id`. Never refetch-and-replace after a write: the message list is read from a GSI, which DynamoDB does not serve consistently, so a read moments after the write can legitimately miss the row. Gap-filling refetches (`onReconnect`) must merge.
- **Every AWS SDK client is wrapped in `retryAfterFreeze()`** (`src/utils/awsFreezeRetry.ts`). Work Amplify freezes mid-flight — a background ISR regeneration above all — resumes minutes later and fails as "Signature expired" (signed before the freeze; the SDK only retries clock skew) or "socket hang up"/EPIPE (AWS closed the pooled connections meanwhile; the SDK retries at once onto the next dead one). The wrapper sends it once more, re-signed, after a short pause for a dropped connection. A new client gets the same wrapper.
- **Await every side effect in a route handler** — `sendEmail`, `logEvent`, the `broadcast*` helpers. They never reject, but on Amplify the SSR function is frozen the moment it responds, so an un-awaited send/publish/write may never happen: new requests never reached dashboards live, and some emails stayed `queued` in EmailLogs forever.
- Server-side AppSync publishing goes over HTTP (`src/lib/appsync-publish.ts`), not the browser socket singleton — that singleton carries reconnect backoff and an 8s handshake built for a long-lived tab, not for a request handler that may be frozen the moment it responds.
- `src/types/` — `index.ts`, `statuses.ts` (`ServiceRequestStatus`, `OfferStatus`), `requests.ts`, `payments.ts`, `events.ts`, `hotDeals.ts`, `reviews.ts`, `alerts.ts`, `commissions.ts`, `siteContent.ts`

### Two User Types (+ admin)

- **Client** — submits service requests, views offers, pays deposit, chats with garages
- **Garage** — views incoming requests, sends offers, chats with clients, manages appointments
- **Admin** — separate auth + `/admin` back office

`userType` from `useAuth()` decides the shell: `AppShell` shows the `Sidebar` to garages always, and to clients everywhere except the landing page. `src/utils/activeNav.ts` picks the single active tab (deepest matching prefix wins).

### Request lifecycle, job completion & alerts

`ServiceRequestStatus`: `pending` → (offer accepted) `appointment` → `completed`, or `cancelled`. `in-progress` exists in the enum and the UI renders it, but no backend code ever writes it.
- **Every transition is a conditional write** on the state it expects (`ConditionExpression`, or a `TransactWrite` across ServiceRequests + Offers), and a failed condition is a 409 with a Greek message. Concurrent accepts/cancels/edits are expected — the E2E suite fires them in parallel.
- **Offers:** one per garage per request — the id is deterministic (`offer_<hash(requestId, garageId)>`) and written with `attribute_not_exists`; legacy random-id offers are found via `ServiceRequestOffersIndex`. Only on a pending request, status is always set server-side, editable only while `pending`, no past dates. All offer creation (garage POST and admin assign) goes through `src/app/api/offers/offerWrites.ts`.
- **Accept:** the price is the stored `offer.offerAmount`, never the body's `appointmentPrice`; the client sends the amount it saw (`expectedAmount`) and a mismatch is 409 `OFFER_AMOUNT_CHANGED`. Needs a pending request with no `acceptedOfferId`, a pending offer, and an active garage (ConditionCheck in the same transaction). Cancel writes the request and its offer in one transaction; admin cancel also rejects the pending offers.
- **Deactivated garages** can't be booked or chatted with, but can still complete and review jobs already booked with them (`complete`/`review` use `requireGarage` + the assignment check). Their dashboard shows the deactivated status panel plus `BookedJobsPanel`, fed by `GET /api/garage/booked-jobs` (`requireGarage`): `account` = `active`/`pending`/`deactivated` (admin deactivation sets `deactivatedAt`, activation removes it) and the still-open bookings with first name, car, date/time and price only. The completion sweeper prompts deactivated garages too.
- **Cancel (client):** only while `appointment` and before the appointment starts in Athens time (`src/lib/appointment-window.ts`).
- **Appointment date/time math is Europe/Athens** whatever zone the runtime is in: use `src/utils/athensTime.ts` (`athensDateTime`, `athensToday`, `athensDaysUntil`, `isPastAthensDate`) or `appointmentEndsAt`/`isCompletionDue`. Never `new Date(\`${date}T${time}\`)` — Amplify's SSR runtime is UTC. The sweeper Lambda carries a copy of the same logic.
- Nothing moves a request out of `appointment` by itself. Once the slot has passed (`isCompletionDue()` in `src/types/reviews.ts`), the garage confirms the job via `POST /api/requests/[id]/complete`, declaring what it **actually charged**. That figure is split into net + VAT and stored as `finalAmounts`.
- Commission is charged on the declared net (`commissionBasis()` in `src/lib/commission-basis.ts`), only for outcome `completed` (`isCommissionable()` excludes `no_show`/`not_done`; legacy rows with no outcome count). The rate is the garage's agreed `Garages.commissionPercent` (set when approving it on `/admin/garages`, or later on `/admin/commissions/[garageId]`) or `DEFAULT_COMMISSION_PERCENT` (15%, deliberately not `DEPOSIT_PERCENT`), **frozen on the job** (`ServiceRequests.commissionPercent`) when the booking is made (accept-offer; the complete route fills it with `if_not_exists` for older bookings), so a later rate change never re-prices a booking; `resolveCommissionPercent()` falls back to the garage's current rate for rows that never got one. **Billing starts on the appointment day:** a booking whose slot has started is billed on the quote's net even if the garage never declares, and on the declared net once it does. A `no_show`/`not_done` declaration gets `outcomeReview: { status: 'pending' }` and is not billed until an admin checks with the client on `/admin/commissions/[garageId]` (`PUT /api/admin/commissions/review/[requestId]`: `confirmed` = waived, `rejected` = billed). A job belongs to the month of its `appointmentDate`. The overview and per-garage pages both build from `billedJobsForMonth()` (`src/app/api/admin/commissions/billedJobs.ts`). The quote (`appointmentPrice`) is only the fallback, and is used as it is: **garages quote net of VAT**, so every garage price the UI shows (offers, bookings, estimate, hot deals) carries "+ ΦΠΑ" (`PLUS_VAT` / `withPlusVat` in `src/utils/vat.ts`, `<PlusVat />`), and the completion form asks "ίδιο ποσό με την προσφορά;" before taking a different final amount, net. The declared VAT rate must be one the completion form offers (`DECLARABLE_VAT_RATES`).
- Chat write rule (`threadWriteState` in `src/utils/chatService.ts`, mirrored by both chat UIs via the messages GET's `canWrite`): every thread is open while the request is pending; afterwards only the winning garage's thread is writable, and a cancelled request is read-only for everyone. Unread badges count exactly the threads the chat lists show. A thread whose last message is the client's waits on the garage, read or not (`awaitsGarageReply`, `GarageThreadList.tsx`): the chat lists and the Προσφορές tab paint it in the logo's NEXT orange (`styles.cardAwaitingReply`), the offer card with a way into the chat.
- **A job another garage got is gone for the garages that lost it (product rule):** `wonByAnotherGarage()` (`src/utils/garageClientView.ts`). It leaves their offers list, and the request detail and chat messages answer 403 `ASSIGNED_ELSEWHERE` (old links open `AssignedElsewhere`), for good, even if the booking is later cancelled. Nothing is deleted: the rows stay, the client keeps the (read-only) conversation, and the admin's request page shows all of it.
- **Completion reasons:** a job that did not happen carries a reason from `NOT_DONE_REASONS` (only `no_show` is a no-show outcome; the rest are `not_done`), and a declared net below the quote carries one from `LOWER_AMOUNT_REASONS` — both stored as `completionReason` (`src/types/reviews.ts`); the complete route refuses either without one.
- Both sides then review each other (`/api/requests/[id]/review`, `reviewService.ts`).
- **Client edits reach the garages:** after any write of something a garage can see (car, άδεια, photos, proposed dates, name, and for the winner surname/phone/email/plate), await `notifyGaragesOfChanges()` (`src/utils/requestChangeNotice.ts`). It emails the garages with a live offer and the one holding the job, naming the fields, never their values, and skips what that garage may not see. A new client-editable field goes in `CHANGE_LABELS`.
- **Declines:** `POST /api/garage/declines` writes `RequestDeclines` (key `<requestId>#<garageId>`) for a pending request the garage has not quoted. The request leaves that garage's feed, its count and the summary badge (all three treat a decline like an offer) and is listed under Προσφορές → Απορριφθείσες. The client is never told.
- **Payments tab (garage, `?tab=payments`):** `garageLedger()` (`src/utils/garageLedger.ts`) lists every job the garage won with the commission `commissionLine()` gives it — the same function as the admin report, so the two never differ — plus the payments it declared in `GarageSettlements`. A declared payment counts against the balance at once; an admin marks it `confirmed`/`rejected` on `/admin/commissions/[garageId]` (`PUT /api/admin/commissions/settlements/[id]`), and a rejected one stops counting. Uses `requireGarage`: a deactivated garage still owes. **Payments page (client, `/requests/[clientId]/payments`):** the bookings with the garage's Δήμος, quote and declared amount; the client confirms or disputes each closed job once (`clientConfirmation` on the request, alert kind `job-confirm`). It settles nothing by itself — the admin reads it next to the job.
- `infra/lambdas/appointment-completion-sweeper` runs every 15 minutes. It emails garages that haven't confirmed and stamps `completionPromptedAt` so the email goes out once. The in-app alert is the main prompt; the email is only a backup nudge.
- **Offers, as the client compares them:** the request page opens cheapest first with a «N προσφορές · από X€» line and a sort (`src/utils/offerSummary.ts`), the garage's optional `notes` (≤500) are on each card, and booking goes through a confirmation sheet (no deposit, free cancel until the slot, the garage sees the phone — keep those lines true). Opening the request (`notifications/seen`, kind `offers`) stamps `clientViewedAt` on its pending offers; the garage sees it. A garage that lost gets the `offer-lost` alert — never the price or the winner — which its offer page (`AssignedElsewhere`) clears (kind `lost`). `GET /api/garage/offer-suggestion` prefills a first quote from the garage's own last offer on the same category, make and model.
- **Requests reach a garage by its `businessTypes`** (`garageTakesCategory` in `src/types/businessTypes.ts`, product rule): paintwork (`BODYWORK_CATEGORIES`) only `bodywork` shops, every other category `mechanic` ones, a garage with no type everything. The feed, the badge (`pendingMarket` carries categories), the browser's live channel (`useRealtimeRequests` gets the types from the summary) and the new-request email Lambda (a copy) all apply it.
- **Offer reminders** (`offer_reminder_client`): the sweeper Lambda, now every 15 minutes, emails a client with live offers and no booking 2h after the first offer, at 09:00 the next morning and 24h after — never 22:00–08:00 Athens, and reminders within 2h of each other go out as one — stamping `offerReminder<Stage>At`.
- Alerts are one flat `Alert` shape (`src/types/alerts.ts`) that the server computes and words in `/api/notifications/summary` and the client renders generically. A new kind of notification is a new `kind` on the server, not a new banner component or another poller.

### Real-time

Dual approach: REST routes persist to DynamoDB, AppSync Events pushes real-time. Used for chat *and* for fanning new requests out to garage dashboards (`requestBroadcast.ts`, `useRealtimeRequests`). `local-appsync-server.js` simulates AppSync in dev.

Chat channels are `request/{requestId}/garage/{garageId}` — always built with `chatChannel()` (`src/lib/realtime-channels.ts`). AppSync Events allows at most 4 segments after the namespace and 50 characters (letters, digits, dashes) per segment and refuses anything else with "Invalid Channel Format" before the authorizer runs; the old single-segment name was ~100 characters and never once subscribed in AWS. The mock enforces the same limits. In AWS, `infra/lambdas/appsync-authorizer` checks every subscribe/publish against the token from `/api/realtime/token`. A garage gets only channels with its own id; a client gets only channels for requests it owns. A new channel name has to fit that convention, or the authorizer rejects it.
- **Token-only.** `ALLOW_API_KEY = False` in `infra/stacks/appsync_stack.py`; the browser never sends the API key and doesn't connect without a token. The authorizer decides per operation: CONNECT with any valid token, SUBSCRIBE by the channel rules (garages must be active), **PUBLISH only for the server's `system` token** — browsers never publish. `/api/realtime/token` refuses inactive garages; `AuthContext` calls `appSyncService.resetIdentity()` when the signed-in user changes.
- The CDK realtime endpoint is a bare host; `appsync-service.ts` adds `wss://` when no scheme is present (without it the socket never connected in AWS). Authorizer results are **not cached** (`authorizer_result_ttl_in_seconds=0`, `ttlOverride: 0`) because AppSync keys the cache on the token alone — a cached CONNECT "allow" would skip every per-channel check.
- In AWS the key lives in Secrets Manager (`nextservice/realtime-jwt-secret`, created by the AppSync stack) and reaches both the authorizer and the Amplify app as a `{{resolve:secretsmanager:…}}` reference — nothing to export before `cdk synth`, and nothing in `cdk.out`. Never hand-add an env var to the Amplify app: CloudFormation rewrites the whole list on the next Amplify deploy and drops it.
- The CDK endpoints are the Events API's `Dns.Http` / `Dns.Realtime` attributes; the host prefix is not the API id.
- `local-appsync-server.js` enforces the same tokens and channel rules locally, so `REALTIME_JWT_SECRET` must be set in `.env.local` or real-time refuses everything in dev.

### The installed app (PWA) and push notifications

The site installs as an app from the browser — no store, no native code (a Capacitor shell is parked on branch `mobile-app`, never on dev). `src/app/manifest.ts` (icons in `public/icons/`, made from the NS mark), `appleWebApp` + `viewport.themeColor` in the root layout, and `public/sw.js`, which does two things only: push notifications, and `/offline.html` for a navigation that fails. It caches nothing else, so the site is never served stale; bump `OFFLINE_CACHE` when the offline page changes. `PwaManager` (root layout) registers the worker on every page; `INSTALL_PROMPT_SCRIPT` (`src/lib/pwa.ts`, inline in `<body>`) keeps Chrome's install offer for the `/app/` button. The site points at `/app/` from the header's menu (everyone), the guest's bottom bar and the desktop header; each carries `.browser-only` (`globals.css`, a `display-mode` media query), so the installed app never shows them.

Push is standard Web Push (`web-push`), one path for Chrome/Edge/Samsung (FCM, WNS), Firefox and Safari (Mac, and iPhone only once installed):
- `src/utils/pushService.ts` sends: `pushToUser` and `pushNewRequestToGarages` (active garages that take the category, like the email Lambda). Triggers: every chat message to the other side (garage sees first name only, as in the chat), a new offer to the client, a booking to the garage, a new request to garages. Like `sendEmail` it never throws and is awaited. A new kind of notification is a new `pushToUser` call with a `tag` (a later one with the same tag replaces it).
- The VAPID key pair is **derived from `JWT_SECRET`** (HKDF) — no extra secret. Rotating `JWT_SECRET` changes it; browsers then re-subscribe on their next visit (`web-push-client.ts` compares the key).
- `PushSubscriptions` table, keyed by a hash of the endpoint, so a device signing in as someone else is re-owned by the same write (`UserSubscriptionsIndex` lists an account's devices). `/api/push/subscriptions` (GET key, POST, DELETE) takes identity from the session only, and **refuses any endpoint not on a known push service** (`PUSH_SERVICE_HOSTS`): the server POSTs to whatever is stored. Logout releases the device first (`releasePush` in `AuthContext`); account closing deletes them all.
- Browser side: `src/lib/web-push-client.ts` + `usePushNotifications` + `PushNotificationsSetting` (garage Ρυθμίσεις → Ειδοποιήσεις, client profile, `/app/`). `enablePush()` must run straight from a tap (Safari). `PushPrompt` asks once in a while: in the installed app, and for garages in a browser too; «Όχι τώρα» rests it 2 days. Turning them off is remembered per browser. A client's requests page (where sending a request lands) offers the app itself (`InstallAppNudge`: one tap where the browser offers the install, else to `/app/`; «Όχι τώρα» rests it 2 days). Safari revokes permission from a site that receives a push and shows nothing, so `sw.js` shows every push on Apple devices; elsewhere it skips one for the conversation already open and focused.
- E2E: the config blocks service workers and pre-dismisses both cards for every spec; the `pwa` specs allow them and fakes the browser's push service. Delivery itself was checked by hand with a real Chrome.

### Notifications (out-of-band)

`ServiceRequests` has a DynamoDB Stream → `infra/lambdas/new-request-broadcast` → SES fan-out to active garages. The Next.js route only writes to DynamoDB. `ses-event-processor` records deliveries/bounces into `EmailLogs` (surfaced in `/admin/emails`).

Lambdas in `infra/lambdas/` are self-contained `index.mjs` files (only the AWS SDK bundled with the runtime) and can't import from the app. `new-request-broadcast` and `appointment-completion-sweeper` therefore carry copies of `baseLayout`, `renderDefinition` (as `renderCopy`) and their own catalog entry (`DEFAULT_COPY`), and read their `email:<template>` override from `SiteContent` themselves. Change one, change the others.

## Data (DynamoDB)

One region per stage (staging `eu-central-1`, production `eu-south-1`), table names are literal (no stage prefix) — the region is what separates the stages' data. **All 19 tables are owned by `NextService-DynamoDB`**, every one with PITR (35 days) and `deletion_protection=True`: Clients, Garages, Vehicles, ServiceRequests, Offers, ChatMessages, AdminUsers, ErrorResolutions, and — imported with `cdk import` on 2026-10-28, having been created by the app — EventLogs, EmailLogs, HotDeals, Payments, WalletTransactions, PerformanceMetrics, SiteContent, Reviews (the `_app_table()` helper), plus RequestDeclines and GarageSettlements (`ensureLedgerTables.ts` locally) and PushSubscriptions (`ensurePushSubscriptionsTable.ts`), made by the stack from the start. The `ensure*Table.ts` helpers now matter only for DynamoDB Local: the Amplify role has no `CreateTable`. A new table goes in the stack first, with the same shape in its `ensure*` spec; changing an imported table's keys/indexes in CDK must match what the helpers create locally.

`Reviews` GSIs: `GarageReviewsIndex`, `ClientReviewsIndex`, `RequestReviewsIndex`. Its partition key is `<requestId>#<direction>`, which is what makes a second review per job per side structurally impossible rather than merely checked. Rating aggregates live on the `Garages`/`Clients` rows as `ratingCount` + `ratingSum` only — the average is derived on read (`ratingAverage()` in `src/types/reviews.ts`).

Notable GSIs: `Clients.EmailIndex/PhoneIndex`, `Garages.TINIndex/MobileIndex`, `Vehicles.ClientVehiclesIndex/VINIndex`, `ServiceRequests.ClientRequestsIndex/VehicleRequestsIndex/StatusIndex`, `Offers.ServiceRequestOffersIndex/GarageOffersIndex/StatusIndex`, `ChatMessages.RequestMessagesIndex/SenderMessagesIndex`.

Schema docs: `docs/databases/dynamodb.md`, `docs/databases/ER-Diagram.md`. Flow docs: `docs/flows/`. Full behaviour spec: `FUNCTIONAL_SPEC.md`.

Local data lives in `dynamodb-local/shared-local-instance.db` (gitignored, `-sharedDb` mode).

## Infrastructure (`infra/`, AWS CDK Python)

Account `766671488262`. Two stages, one region each, declared once in `STAGES` (`infra/app.py`):

| Stage | Region | Branch | URL |
|---|---|---|---|
| `staging` (default) | `eu-central-1` Frankfurt | `dev` | https://dev.d3ku6yajf4j6y8.amplifyapp.com |
| `production` | `eu-south-1` Milan (closest to Greece, 31 ms vs 54 ms) | `production` | https://www.nextservice.gr (also production.d22r1orgditcqx.amplifyapp.com) |

Stacks (same names in both regions): `NextService-DynamoDB`, `-S3`, `-Monitoring`, `-AppSync`, `-Amplify`, `-Notifications`. Plus `NextService-DNS`, production only.

```bash
cd infra && source .venv/bin/activate
cdk synth
cdk deploy --all                                                  # staging
cdk deploy --all -c stage=production -o cdk.out.production  # production (gitignored; infra/cdk.out is staging)
```
- A bare `cdk` command always targets staging; production only with `-c stage=production`.
- Regional names (tables, functions, topics, secrets, log groups) are identical across stages. Only account-global names differ: the Amplify IAM role (`nextservice-amplify-role[-production]`) and the S3 bucket (`nextservice-uploads-<account>-<stage>`). Each role reaches only its own bucket.
- Each region has its own Secrets Manager copies: `nextservice/auth-secrets` and `nextservice/realtime-jwt-secret` are generated per stage by the stacks; `nextservice/github-token` is created by hand once per region.
- **Rotating** `JWT_SECRET`, `ADMIN_JWT_SECRET` and `REALTIME_JWT_SECRET`: raise the stage's `secrets_generation` in `STAGES` and deploy AppSync + Amplify (`infra/stacks/secret_rotation.py`). The values are generated in a Lambda and never printed. The stage switches over with its next Amplify build (the bundle inlines them), which signs everyone out; real-time is down between the deploy and that build.
- Milan is an opt-in region: Amplify assumes the role there as `amplify.eu-south-1.amazonaws.com` (`OPT_IN_REGIONS` in `amplify_stack.py`), or every build fails with "Unable to assume specified IAM Role". The same misleading error also means the region's own GitHub App ("AWS Amplify (<region>)", e.g. github.com/apps/aws-amplify-eu-south-1) isn't installed on the repo — each region needs its own install, even with token cloning.
- SES is per region. Staging's `nextservice.gr` identity was made by hand; production's is in the Notifications stack (`manage_ses_identity`). Production access is requested per region.
- **www.nextservice.gr is Amplify** (production, since 2026-11-02): `domain_prefixes` in `infra/app.py` connects it, and Amplify writes the `www` record and its certificate's validation CNAME into the zone itself — the DNS stack declares neither. The apex is still Pointer's WordPress, which 301s every path to `www`; it stays there until mail clients are known not to use the bare domain as their server. Rollback: empty `domain_prefixes`, put `site_url` back, and redeploy DNS (its `www` record returns) and Amplify.
- **DNS is Route 53, in CDK** (`NextService-DNS`, `infra/stacks/dns_stack.py`, deployed with `-c stage=production` only; one zone serves both stages). The domain is still *registered* at Pointer, which only holds the name servers. That file is the whole zone: a record set in Plesk is not served. Mail is still hosted at Pointer (MX, mail/webmail, SRV, SPF, Plesk's `default._domainkey`), so keep those intact; each region's SES DKIM CNAMEs are listed in `SES_DKIM_TOKENS`. The zone has `RETAIN` and the stack termination protection — deleting either takes site and mail offline.
- Seed/maintenance scripts default to `eu-central-1`; pass `REGION=eu-south-1` to aim one at production.

Amplify quirk: app-level env vars are **build-time only**. Anything the SSR runtime needs must also be listed in the `env` block of `next.config.ts`.

IAM: the Amplify SSR role's DynamoDB permissions in `infra/stacks/amplify_stack.py` list every table and operation explicitly. A new table, or a new operation type (e.g. a `TransactWrite` `ConditionCheck` needs `dynamodb:ConditionCheckItem`), must be added there — DynamoDB Local doesn't enforce IAM, so a missing grant passes every local test and fails as AccessDenied in AWS.

## Environment

`.env.local` (never commit; contains real Stripe/JWT secrets). Keys in use:
- `DYNAMODB_ENDPOINT` (`http://localhost:8000` locally), `REGION`, `S3_BUCKET_NAME`
- `ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` — optional explicit AWS creds (IAM role in prod; `.aws/` profile as dev fallback)
- `NEXT_PUBLIC_APPSYNC_*` — endpoint, WS endpoint, API key, region
- `JWT_SECRET`, `SESSION_EXPIRY`, `ADMIN_JWT_SECRET`, `ADMIN_SESSION_EXPIRY`, `ADMIN_EMAIL`
- `REALTIME_JWT_SECRET` — signs the short-lived tokens the browser presents to AppSync (`/api/realtime/token`). **Required locally too**: without it that route 500s, `getRealtimeToken()` returns null, and real-time falls back to an API key the production authorizer rejects. Any random string works for local dev; in AWS it comes from Secrets Manager (see Real-time).
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_PAYMENTS_ENABLED`, `NEXT_PUBLIC_PAYMENTS_REFUNDS_ENABLED`, `DEPOSIT_PERCENT`, `CANCELLATION_DEADLINE_DAYS`
- `SES_FROM_ADDRESS`, `SES_REGION`, `SES_CONFIG_SET`, `NOTIFICATIONS_ENABLED`
- `SITE_URL`, `NEXT_PUBLIC_APP_URL`
- `TABLE_PREFIX` and the per-table overrides (`ADMIN_USERS_TABLE`, `EVENT_LOGS_TABLE`, `EMAIL_LOGS_TABLE`, `HOT_DEALS_TABLE`, `PAYMENTS_TABLE`, `WALLET_TRANSACTIONS_TABLE`, `PERFORMANCE_TABLE`, `ERROR_RESOLUTIONS_TABLE`, `SITE_CONTENT_TABLE`, `REVIEWS_TABLE`) — all read only in `src/lib/tables.ts`; local-only (not in the `next.config.ts` env block)

Local dev takes the DynamoDB-Local path only when `NODE_ENV=development` **and** `DYNAMODB_ENDPOINT` is set.

Path alias: `@/` maps to `src/`.

## Design System

The app uses a complete Material Design 3 system: Inter (latin + greek subsets), Material Symbols Outlined icons, MD3 color tokens in `tailwind.config.js`, and class-string constants in `src/styles/styles.ts`. Light mode only.

**An icon's name is never text in the page.** `Icon` puts it in `data-icon` and `globals.css` draws it (`.material-symbols-outlined[data-icon]::before`); written as the span's text, "arrow_forward" and "check_circle" were read by search snippets, AI crawlers and copy/paste as part of the page (77 of the homepage's 1,000 words). Use `<Icon>`, or `data-icon` on a hand-written span; `e2e/icons.spec.ts` fails a public page that has one as text. The admin's older spans still carry the name as text, which is fine behind the login.

**Before writing or restyling any UI, load the `nextservice-design` skill** (`.claude/skills/nextservice-design/SKILL.md`) — it has the full token set, type ramp, component API and signature elements. Never hardcode hex values or duplicate a shared component. `src/styles/` is in Tailwind's `content` (`tailwind.config.js`): it was not, and a class only `styles.ts` used was silently never generated.

The optimised `/_next/image` copies are cached for a day (`images.minimumCacheTTL`, AVIF then WebP), so **replace a picture under a new file name** and update what points at it (`src/data/offers.json`, the `HotDeals` rows); the same name can show the old one for up to a day. Files under `public/` are served by Amplify itself with `max-age=5`: `headers()` in `next.config.ts` does not reach them (that takes Amplify `customHeaders`, i.e. the CDK app).

Logo: `public/images/next_logo.svg` on light backgrounds, `next_logo_on_dark.svg` (white SERVICE + gear) on dark ones such as the landing photo and the admin sidebar — the charcoal parts vanish there. It is 2114×717, so give `next/image` matching `width`/`height`.

Loading states: every button that fires a request or a navigation shows a spinner. Use `Spinner` (`src/components/Spinner.tsx`) with `useAsyncTask` for requests and `useNavigation` for route changes — a bare `router.push` gives the user no feedback at all.

## Rules

- **NEVER commit automatically.** Only commit when the user explicitly asks for it.
- Check `lsof -i :3000` before starting the dev server — it is often already running.
- Never read `.env*` or `.aws/` files.
- All AWS infra is CDK-managed in `infra/` — never suggest manual Console/CLI changes.
- Clean up any temporary/test/debug files before completing work.
- Use existing shared components from `src/components/` rather than creating duplicates.
- Follow the page structure convention: `src/app/<page-name>/page.tsx` + `components/` subfolder.
- UI text is in Greek (the app targets the Greek market).
- The copy on `/about`, `/faq`, `/locations`, `/location/[slug]`, `/terms`, `/privacy`, `/contact` and the landing-page FAQ is **admin-editable** via `/admin/content`. `src/data/content/pages.ts` and `src/data/locations.ts` hold the copy the build ships with; a DynamoDB row only ever overrides it, so those files stay the fallback and must never be emptied. Editing copy there is still fine — it is what a fresh environment renders. These pages (and `/`, for its FAQ) are ISR with `revalidate = 60`: on Amplify an admin save's `revalidatePath` only reaches the server that handled it, so the window is what bounds how long the rest serve the old copy (~1–2 min with the 60s content cache). "Reset" deletes the override row — never write the shipped copy back as a row, which would freeze it.
- Admin-authored text is rendered through `src/components/content/RichText.tsx`, which parses a tiny markup subset (`**bold**`, `*italic*`, `[text](href)`) into React elements. **Never** introduce `dangerouslySetInnerHTML` for it, and never widen the href allowlist beyond relative / `https:` / `mailto:` / `tel:`.
