# Privacy and security review of SLOVO 1.0 (2026-12-10)

Read-only review of `origin/main` at `af4c886` (7 commits after build 12's cut `81f5c47b2`; none of the 7 touches telemetry, accounts or legal text in a way that changes a finding below). No code changed, no database written. Throwaway tests ran outside the repo and were deleted.

Severity scale: crash / data loss / wrong behaviour / minor. "Doubtful" marks a finding whose mechanism or impact is not proved.

Counts: crash 0, data loss 0, wrong behaviour 8, minor 18 (6 of them doubtful).

## Findings

| #   | Where                                                                                                                                                           | Scenario (state -> wrong result)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Severity        | Confidence                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------ |
| 1   | `apps/mobile/src/analytics/posthog-analytics.ts:83-85` (`stop()` only calls `optOut()`)                                                                         | Reader is offline, events with the Install id wait in PostHog's persisted queue -> reader turns «Ділитися анонімною статистикою» off -> next AppState change runs `flush()`, which does not check `optedOut` -> queued events reach `eu.i.posthog.com/batch/` after the reader refused. Breaks ADR 0068 and the port comment `analytics.ts:274` ("drop what waits"). Proved: throwaway script on the real `@posthog/core@1.69.2` (queue 2 offline, `optOut()`, online `flush()` -> one `/batch/` POST). Fix: clear the queue in `stop()`. | wrong behaviour | high (mechanism), medium (how often)             |
| 2   | `.github/workflows/staging-reset.yml:3-6` vs `editions/uk/legal/privacy.md:173`                                                                                 | Staging is a Neon branch reset to production by hand only -> a reader deletes the Account -> email, words and progress stay in staging until someone runs the reset (weeks) -> policy promises they "зникають назавжди" after 6 hours.                                                                                                                                                                                                                                                                                                    | wrong behaviour | high                                             |
| 3   | `packages/core/src/analytics/pick-answered.ts:26`, `packages/contracts/src/analytics-events.ts:144`, switch on in `editions/uk/edition.json` vs `privacy.md:95` | Reader answers a pick question -> PostHog gets `entryId`, the shown options and the chosen one -> policy says game/quiz events never say which entry. Added 08.12 after the policy date.                                                                                                                                                                                                                                                                                                                                                  | wrong behaviour | high                                             |
| 4   | EAS Update in `apps/mobile/app.config.ts` vs `privacy.md:158-169`                                                                                               | Every launch, statistics off or not, the app sends a persistent `EAS-Client-ID` and the IP to `u.expo.dev` -> Expo is not named among the processors. Same for Sentry release-health sessions, which start at launch without consent (ADR 0048, `apps/mobile/src/app/_layout.tsx:33`): named, but the policy should say they run without consent.                                                                                                                                                                                         | wrong behaviour | high                                             |
| 5   | `apps/backend/src/admin/admin-sign-in.ts:20-27, :202`, `admin-procedures-sign-in.ts`                                                                            | Attacker who knows the owner's email sends 3 wrong `verifyCode` every 15 min (no per-IP limit) -> the owner's email stays locked, the owner cannot sign in to the admin; or 10 `requestCode` an hour -> codes silently stop arriving. No data exposure. Traced, not run end-to-end.                                                                                                                                                                                                                                                       | wrong behaviour | high (traced)                                    |
| 6   | Mood sync (Sync records) vs `privacy.md:48`                                                                                                                     | Daily Mood check-ins and the view history are synced to the server -> neither is in the policy's list of synced data.                                                                                                                                                                                                                                                                                                                                                                                                                     | wrong behaviour | high                                             |
| 7   | Data export vs `privacy.md:186`                                                                                                                                 | «Експортувати мої дані» -> file omits Mood, badges, hidden Entries and freezes that the server holds -> right of access/portability answered incompletely.                                                                                                                                                                                                                                                                                                                                                                                | wrong behaviour | medium                                           |
| 8   | `apps/backend/src/admin/admission.ts:147`, `apps/backend/src/content/content-queue.ts:121` vs `privacy.md:52`                                                   | Invited admin users (not only the owner) see the email of signed-in error reporters -> policy says only the owner sees Account data.                                                                                                                                                                                                                                                                                                                                                                                                      | wrong behaviour | medium-high (depends on invited admins existing) |
| 9   | `packages/contracts/src/analytics-events.ts` vs `privacy.md:94-100`                                                                                             | PostHog gets events the policy does not list: Mood, visit length, `featureUsed`, failed-search length, notification-permission answer, NPS, A/B variants, person properties from the questionnaire.                                                                                                                                                                                                                                                                                                                                       | minor           | high                                             |
| 10  | `apps/backend/src/database/schema.ts:162`, `account/authenticator.ts:57, :257-261` vs `privacy.md:14`                                                           | Anyone asks for a sign-in code and never makes an Account -> `sign_in_code_editions` keeps `sign-in-otp-<email>` in plain text forever (deleted only with an Account, `authenticator.ts:340`) -> stored email of a non-reader the policy does not cover.                                                                                                                                                                                                                                                                                  | minor           | high                                             |
| 11  | `packages/core/src/search/search.ts:398-400`                                                                                                                    | With consent, `counters.searchNotFound` sends the raw query text to our backend -> a query can hold anything the reader typed; the policy does not say the text is sent.                                                                                                                                                                                                                                                                                                                                                                  | minor           | high                                             |
| 12  | `packages/core/src/statistics/statistics-consent.ts:75` (ADR 0210)                                                                                              | A Rule or kill switch turns the remote `statisticsConsent` switch off -> EEA readers who never chose get statistics on silently. By ADR, but a compliance foot-gun.                                                                                                                                                                                                                                                                                                                                                                       | minor           | doubtful (by design)                             |
| 13  | `privacy.md` (whole)                                                                                                                                            | Statistics are on by default outside the EEA and asked first inside it; the policy says neither, nor the legal basis, nor the transfer to the US.                                                                                                                                                                                                                                                                                                                                                                                         | minor           | high on code, legal weight doubtful              |
| 14  | `apps/backend/src/rate-limits.ts` vs policy "at most a day"                                                                                                     | Rate-limit rows live up to 24 h + the 1 h sweep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | minor           | high                                             |
| 15  | `apps/site` FAQ and footer                                                                                                                                      | FAQ says only what an Account needs is collected; footer calls the page «Політика конфіденційності», the page says «Політика приватності».                                                                                                                                                                                                                                                                                                                                                                                                | minor           | high                                             |
| 16  | `editions/uk/legal/terms*`                                                                                                                                      | Terms name no operator and no governing law.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | minor           | medium                                           |
| 17  | repo                                                                                                                                                            | No App Store privacy label or `PrivacyInfo` record in the repo, so the label filed for build 12 cannot be checked against the flows. What the code implies: Contact Info (email, linked, app functionality), Identifiers (device/install id, not linked), Usage Data and Diagnostics (not linked, analytics / app functionality), Search History (query text, not linked); no tracking.                                                                                                                                                   | minor           | medium                                           |
| 18  | `apps/backend/src/rate-limits.ts` (`codeChecksPerEmailPerDay` 25, `codesPerEmailPerDay` 10)                                                                     | Same targeted lock-out as #5 for a reader's email sign-in, for a day. Likely the accepted cost of #649.                                                                                                                                                                                                                                                                                                                                                                                                                                   | minor           | doubtful                                         |
| 19  | `apps/backend/src/admin/accounts.ts:447`                                                                                                                        | Owner deletes an Account -> Sign in with Apple token is not revoked at Apple.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | minor           | doubtful (impact)                                |
| 20  | `packages/ui/src/primitives/useNameSubmit.ts:33`                                                                                                                | Saving a name fails -> `console.error` with the raw error, bypassing `log.ts` scrubbing (`no-console` covers only `apps/mobile`). Device log only.                                                                                                                                                                                                                                                                                                                                                                                        | minor           | high (skip), low (that it holds PII)             |
| 21  | `apps/mobile/src/analytics/posthog-analytics.ts:72`                                                                                                             | `track` that read "on" before the switch-off runs after `stop()` -> `optIn()` again and one event goes. Not reproduced.                                                                                                                                                                                                                                                                                                                                                                                                                   | minor           | doubtful                                         |
| 22  | `privacy.md:173`                                                                                                                                                | "Neon keeps history 6 hours": no setting in the repo; the Launch plan's default may differ. Check the Neon console.                                                                                                                                                                                                                                                                                                                                                                                                                       | minor           | doubtful                                         |
| 23  | iOS native crashes                                                                                                                                              | Native crashes bypass `beforeSend`; they may carry Sentry's installation id as `user.id` and the IP unless the Sentry project drops them. Not verifiable here (no native libs).                                                                                                                                                                                                                                                                                                                                                           | minor           | doubtful                                         |
| 24  | Agent tokens (backend)                                                                                                                                          | Never expire, live until revoked. By design.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | minor           | high                                             |
| 25  | `apps/mobile/src/analytics/posthog-analytics.ts` (`create`)                                                                                                     | PostHog client fetches `/flags` and remote config though the app uses no PostHog flags (`disableRemoteFeatureFlags` unset); only after consent.                                                                                                                                                                                                                                                                                                                                                                                           | minor           | high                                             |
| 26  | `pnpm audit --prod`                                                                                                                                             | 7 advisories (6 moderate, 1 low): `glob`, `minimatch`, `terser` (only via `@sentry/node` -> `@sentry/bundler-plugins` and Expo CLI / Remotion build tooling), `css-what` (via `react-native-svg`, `astro`, `node-html-parser`; the only runtime parse, `packages/content-rules/src/quote-check.ts:30-35`, uses fixed selectors). None reachable with attacker input.                                                                                                                                                                      | minor           | high                                             |

## The three worst

1. #1: events sent to PostHog after the reader turned sharing off.
2. #2: deleted Accounts survive in the staging database beyond the promised 6 hours.
3. #3 and #4: the policy contradicts what PostHog gets (exact Entry) and omits Expo as a processor.

## Areas found sound

- Secrets in the tree: no keys, tokens, DSNs or private keys in tracked files; `apps/backend/.env.example` holds only placeholders and public ids; test files use AWS's documented example key. History check limited: the clone is shallow (51 commits); CI's gitleaks scans every push and PR.
- Workflows: no `pull_request_target`, `workflow_run` or `issue_comment`; every secret-bearing job runs on push to `main`, schedule or `workflow_dispatch`; deploy, OTA and staging secrets sit in `production` / `staging` environments; the PR-footer job checks out the base commit only. Fork PRs get no secrets.
- PostHog identity: distinct id is the Install id only; no alias, email, Account id or session token; `signedIn` is a boolean; screen names are route templates.
- Nothing before consent: the PostHog SDK is created on the first event that passed the consent check (Sentry and EAS Update are the by-design exceptions in #4).
- Sentry (JS side, app and backend): `sendDefaultPii` off, `beforeSend`/`beforeSendTransaction` scrub; backend sends route, status and the scrubbed error only.
- Tokens on the device: session token in the Keychain, sent only as a `Bearer` header.
- Account deletion: one transaction; the cascade takes Sessions, sign-in methods and Sync records; error reports are detached; no other table references the Account (except #10).
- Admin, Agent and CI tokens: crypto-random, stored hashed, compared in constant time; cookie `HttpOnly`/`Secure`/`SameSite=Strict`; no token in a query string; a write header is required as well.
- CORS: none on the API; only Studio's `/assets/*` answers `*`, without credentials.
- Backend logs: email, tokens and IP redacted; IP trusted only from Cloudflare, `EDGE_SECRET` stops direct hits.
- Sign-in codes: stored hashed, 5 tries a code, no email enumeration.
- PostHog query from the backend (`variantResults`): the feature name is checked by `FEATURE.test` (`posthog-client.ts:137`); a throwaway test confirmed a hostile name is rejected.
- Legal pages vs flows elsewhere: no IP stored by the server, Google/Apple sign-in text, deletion flow, Railway, ZeptoMail and PostHog regions, the site's analytics, no tracking. Only a Ukrainian version exists, so no language mismatch.

## Detail

The sections below are the working notes behind each finding (file:line traces on both sides). Their own numbering (F1…) is per area; the table above maps them: mobile F1 = #1, F2 = #21, F3 = #20, N1 = #4/#23, N2 = #12, N3 = #25, N4 = #11; backend F1 = #10, F2 = #5, F3 = #18, F4 = #19, F5 = #24; legal F1 = #3, F2 = #9, F3 = #6, F4 = #7, F5 = #2, F6 = #22, F7 = #4, F8 = #8, F9 = #13, F10 = #23, F11 = #14, F12 = #15, F13 = #16, F14 = #17.

### Mobile client telemetry: security and privacy review (read-only, origin/main af4c886)

#### Findings

##### F1. Events queued while offline still go to PostHog after the reader turns sharing off

- Where: apps/mobile/src/analytics/posthog-analytics.ts:84-86 (`stop()` only calls `client.optOut()`); packages/core/src/analytics/analytics.ts:273-275 (the port's contract says "send nothing more and **drop what waits**"); @posthog/core 1.69.2 posthog-core-stateless.js:255-258 (`optOut` only sets the OptedOut flag), :826-877 (`_flush`/`_flushRoute` never check `optedOut`), :844 + `shouldRetainBatchOnError` (a network error keeps the batch in the persisted queue); posthog-react-native 4.87.3 dist/posthog-rn.js constructor: `AppState.addEventListener('change', () => this.flush())`.
- Scenario: sharing on, the phone is offline or the request fails. `track` (flushAt 1) queues `$identify` and `reviewAnswered` and so on, and the failed batch stays in the persisted queue. The reader then turns «Ділитися анонімною статистикою» off: settings.ts:206 calls `analytics.stop()` and then `optOut()`, but the queue stays. On the next app-state change (going to the background or returning), `flush()` runs. If the network is back, it sends the queued events, each with the Install id as distinct_id, after the reader said no. Expected: nothing leaves once the switch is off (ADR 0068 "Off, nothing is sent and nothing is queued"; the port's own docstring).
- Proof: throwaway test /tmp/claude-0/s/362320326295/scratchpad/optout-queue.cjs drives the real @posthog/core in this order: offline, then identify and capture (the queue holds 2), then `optOut()` (optedOut=true), then online, then `flush()`. Output: `sent after optOut: [ 'https://eu.i.posthog.com/batch/' ]`.
- Not reached in a later run: while the switch is off the client is never created (posthog-analytics.ts:72), so the leftover queue only goes out if the reader turns sharing back on. That is in-consent, but those are stale events.
- Fix idea: `stop()` must also empty the persisted queue. Note that `reset()` deliberately keeps the Queue (posthog-core.js:111-119). Options: clear the queue keys through the client's persisted properties after `optOut()`, or create the client with in-memory persistence so a failed batch can't outlive the switch.
- Severity: wrong behaviour (consent breach, GDPR-relevant for EEA readers). Confidence: high on the mechanism, medium on how often it happens (it needs a failed send followed by a switch-off in the same run).

##### F2. Rare race: `track` can opt PostHog back in after `stop()` (DOUBTFUL)

- Where: packages/core/src/analytics/analytics.ts:388-395 (it awaits `userState.read(shareCounters)`, then calls `port.track`); posthog-analytics.ts:73 (`if (client.optedOut) void client.optIn()`).
- Scenario: a `track` whose read resolved `true` before the switch-off is written, but whose continuation runs after settings.ts:206 `stop()`. That `track` re-opts the client in (persisted) and sends one event after the switch-off. Later events are blocked by the gate.
- Why doubtful: `update` awaits the write before `stop()`, and a read issued before the write normally resumes before the write resolves. I could not construct a real interleaving with expo-sqlite. Severity: minor. Confidence: low.

##### F3. `useNameSubmit` writes an unscrubbed error to the device log

- Where: packages/ui/src/primitives/useNameSubmit.ts:33 `console.error(failure, error)`. It is used by apps/mobile/src/progress/profile-screen.tsx:417-437 ("Could not keep the reader name") and by the Collection name sheets.
- Scenario: keeping the reader name or a Collection name fails. The raw error, with its message and stack, goes to the device log without the scrub of apps/mobile/src/diagnostics/log.ts. ADR 0048 says the app logs only through `log.ts`. The `no-console` error rule covers apps/mobile but not packages/ui.
- No network path: Sentry has no console capture and breadcrumbs are off, and PostHog console autocapture is off by default. Severity: minor. Confidence: high that the scrub is skipped, low that a token or email is actually in that error.

##### Design notes (not code defects; for the owner and the privacy policy)

- N1. Sentry starts at launch for everyone, EEA readers who declined statistics included (apps/mobile/src/app/_layout.tsx:33). That is by ADR 0048, which uses no consent. Release-health sessions carry Sentry's own installation id, and the transport sees the IP. Native crashes bypass `beforeSend`, so IP and scrubbing must be set in the Sentry project, as ADR 0048 already says. The policy must name these.
- N2. `statisticsConsent` is a remote Feature Switch (statistics-consent.ts:75). A Rule or a kill switch that turns it off makes `sharedBy(undefined)` true for EEA readers who never chose, so sending starts silently. This is by ADR 0210 ("Off, no one is asked and the switch is on"), but it is a compliance foot-gun.
- N3. The PostHog client sends `/flags` (posthog-core.js:226, `reloadFeatureFlags` on identify) even though the app uses no PostHog flags; `disableRemoteFeatureFlags` is not set. It also sends a remote-config GET on init. Both happen only after consent. `$geoip_disable` is set, but PostHog still receives the IP unless the project discards it.
- N4. `searchNoResult` sends only the length to PostHog, but `counters.searchNotFound` (packages/core/src/search/search.ts:398-400) sends the **query text** to our backend, gated by consent. A query may hold anything the reader typed. The policy should say so.

#### Sound sub-areas (checked)

- PostHog distinct id: it is the Install id only (analytics.ts:310). There is no alias, no `register`/super properties, and no email, Account id or Session anywhere. `identify(installId)` is called without properties. The person properties are only `questionnaire_<question>` (allowed by ADR 0068). `signedIn` is a boolean (ADR 0225).
- PostHog options: EU host, no session replay, no lifecycle events, no surveys, no flag preload, geoip off, no PostHogProvider/touch autocapture. Error-tracking autocapture defaults to off locally, so a remote config can't switch it on (handlers are not installed).
- `$device_name` is the model name (`modelName`/`getModel`), not the user-given phone name.
- Screen and tap names: these are route patterns from `useSegments` (`/entry/[id]`). Tap ids pass `isControlId` (letters and hyphens only), so testIDs with Entry or Collection ids (`k_…`) or digits are dropped.
- The Install id is `sync: 'device-only'` (packages/core/src/edition/records.ts:41) and never goes to our backend. Rollout buckets are computed on the phone.
- Nothing is sent before consent: every sender asks `sharedBy`/`sharesStatistics` (analytics.ts:394, counter-sending.ts:143/181, counter-deltas.ts:176/210, search.ts:398, onboarding.ts:406). For a reader who is asked, the switch stays off until a choice is made. The `shareCounters` record is device-only. Declining in onboarding sends no unit (settings.ts:207 needs before=true). The PostHog SDK is only required and constructed on the first event that passes the gate, so no network call to PostHog happens before consent.
- Sentry JS: sendDefaultPii false, no breadcrumbs, no screenshot or view hierarchy, no failed-request capture, empty tracePropagationTargets, no setUser/setTag anywhere. `beforeSend` drops user, request, breadcrumbs, server_name, extra and device.name and scrubs the message and exception values. `beforeSendTransaction` keeps only app.start. The DSN comes from the environment.
- Tokens: the Session (token and email) is in the Keychain through expo-secure-store with AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY (apps/mobile/src/account/session-store.ts:57-72). The token is sent only as `authorization: Bearer` (packages/contracts/src/api.ts:185) and never in a URL. There is no `console.*` in apps/mobile outside log.ts. A release build refuses a non-https or localhost API URL (app.config.ts:262+).
- No remote push tokens are fetched (local notifications only).

#### Third-party SDKs and data flows the app actually sends

| Destination                                                           | What                                                                                                                                                                                                                                                                                                                      | When                                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| PostHog EU (eu.i.posthog.com /batch, /flags; eu-assets remote config) | events (typed list in analytics.ts) + edition, signedIn, variant_*; distinct_id = Install id, `$anon_distinct_id` (PostHog's own uuid), `$set` questionnaire answers; SDK props: app name/version/build, OS, device model and manufacturer, locale, timezone, screen size, PostHog session id; IP at transport (no geoip) | only while statistics sharing is on (after consent for EEA); flushed per event; see F1 for after opt-out |
| Sentry (DSN host)                                                     | crash and error events (stack, device model, OS, release, environment = Update channel; scrubbed messages; native crashes unscrubbed by the client), release-health sessions with Sentry's installation id, 10 % app-start transactions; IP at transport                                                                  | at every launch and foreground, no consent switch                                                        |
| Expo EAS Update (u.expo.dev)                                          | update check: runtime version, platform, channel, expo-updates' EAS client id header; IP                                                                                                                                                                                                                                  | every launch (ON_LOAD)                                                                                   |
| Own backend (EXPO_PUBLIC_SLOVO_API_URL)                               | Feature Switch rules GET (edition only); content patches; Account calls with Bearer Session; sync; anonymous counters (community, questionnaire, searchNotFound **with the query text**, statisticsOff unit); mistake reports                                                                                             | switches/content at launch, foreground, every 2 min; counters only with consent                          |
| Media host (Recordings, language packs)                               | file GETs by Word id and voice; IP                                                                                                                                                                                                                                                                                        | when audio or a pack is needed                                                                           |
| Google Sign-In (Google)                                               | OAuth through the Google SDK; ID token to our backend                                                                                                                                                                                                                                                                     | on the reader's tap                                                                                      |
| Apple Sign in                                                         | identity token and authorization code to our backend                                                                                                                                                                                                                                                                      | on the reader's tap and on account deletion                                                              |
| Apple (system)                                                        | share sheet, local notifications, widget, Spotlight                                                                                                                                                                                                                                                                       | local, nothing from the app's code                                                                       |

### Backend security/privacy review (origin/main af4c886)

Scope: apps/backend, packages/server-core, packages/contracts, apps/admin (auth). Read-only. One throwaway vitest file was run and deleted (git status clean).

#### Findings

##### F1. `sign_in_code_editions` keeps the plain email of everyone who ever asked for a code, forever

- Code: apps/backend/src/database/schema.ts:162-166 (identifier = `sign-in-otp-<email>`, authenticator.ts:57); written on every code request, authenticator.ts:257-261; the only delete is the Account delete, authenticator.ts:339-341. No cron, sweep or delete on successful sign-in (grep of `signInCodeEditions` shows only these sites).
- Scenario: someone requests a code for an email (a typo, someone else's address, a reader who never finishes sign-in) -> no Account is created, but the row with the email stays in the table indefinitely. `sign_in_codes` itself is swept by better-auth (internal-adapter.mjs:836-850, expired rows deleted at most hourly), so only this table leaks.
- Policy mismatch: editions/uk/legal/privacy.md:14 ("the only personal data stored is the Account email") and :42 ("the code lives briefly").
- Severity: minor (privacy / retention). Confidence: high.

##### F2. Anyone who knows the owner's email can keep the owner out of the admin indefinitely

- Code: packages/server-core/src/admin/admin-sign-in.ts:20-27 (ATTEMPTS=3, block 15 min; CODES_PER_EMAIL 10/h), :202-204 (`withCode` takes an attempt on `adminSignIn:<email>` before it knows the user or code), :229-236 (requestCode counts per email); apps/backend/src/admin/admin-procedures-sign-in.ts:43-56 (verifyCode/signIn pass no IP, so no per-IP limit applies to them); admission.ts:250 (`sign-in` callers need only the `x-…` write header, no session).
- Scenario: 3 bogus `verifyCode` calls per 15 min for the owner's email -> owner's email is blocked (`TOO_MANY_REQUESTS`) all the time; or 10 `requestCode` per hour from up to 20 req/10 min per IP -> the owner's own requests silently send no code. Locks the owner (and every Admin user) out of the admin.
- Severity: wrong behaviour (targeted DoS, no data exposure; brute force itself is well bounded). Confidence: high (traced), not run end-to-end.

##### F3. Same targeted lock-out for a reader's email sign-in (likely an accepted trade-off of #649)

- Code: packages/server-core/src/account/sign-in-limits.ts:17-31, :74-76. `codeChecksPerEmailPerDay`=25 and `codesPerEmailPerDay`=10 are keyed by the victim's email; one IP allows 30 checks / 20 requests per 10 min.
- Scenario: 25 bogus checks for victim@x -> the victim cannot sign in by code for 24 h; 10 requests -> the victim also gets 10 unwanted mails and cannot request one more that day. Google/Apple sign-in still works.
- Severity: minor. Confidence: high on the mechanism; doubtful whether it counts as a defect (it is the price of the guessing cap).

##### F4. Deleting an Account by the owner does not revoke Sign in with Apple (doubtful / minor)

- packages/server-core/src/account/accounts.ts:447-453 calls `authenticator.delete` without `appleRevoker`; only the reader's own delete revokes (accounts.ts:365-377), and only when the app sends an authorization code. The Apple link stays at Apple's side. Severity: minor. Confidence: high on code, doubtful on impact (Apple requires revocation on user-initiated deletion).

##### F5. Agent tokens never expire (by design, note only)

- packages/server-core/src/admin/admin-access.ts:412-440, admin-store-agent-tokens.ts: a token lives until revoked; no expiry column. Scoped to content writes (admission.ts WRITERS), stored as hash, 40 chars of 62 from crypto randomInt, prefix-checked. Severity: minor. Confidence: high.

##### Checked and not a defect

- `variantResults` interpolates `feature` into HogQL (posthog-client.ts:138), but `FEATURE.test()` guards it (posthog-client.ts:137): proved with a throwaway test, the injection payload is refused (throws -> a 500 for the admin, cosmetic).

#### Sub-areas found sound (one line each)

- Account deletion: one transaction deletes sign_in_codes + sign_in_code_editions + accounts; FK cascades take sessions, sign_in_methods, user_records; mistake_reports.account_id set null (as the policy says); action log keeps email only on owner deletion (ADR 0204, policy :52). No other table references accounts (schema grep). PostHog/Sentry hold no account id (mobile identifies by Install id only, apps/mobile/src/analytics/posthog-analytics.ts:73). Rate-limit rows are HMACs swept on expiry. Neon PITR 6 h matches policy :173.
- Admin session: 40-char random token, stored as hash, HttpOnly; Secure; SameSite=Strict; Path=/v1/admin, idle 8 h / max 30 d, writes need the admin header, role read live from the active user, removal deletes sessions.
- Admission: every admin procedure has a compile-checked admission; CI token and edge secret compared with timingSafeEqual over SHA-256; Bearer of a bad agent token refused; no token in query strings; request log logs `c.req.path` (no query).
- Reader auth: OTP hashed (better-auth `storeOTP: 'hashed'`), 5 tries per code, better-auth HTTP handler not mounted, its own rate limit off but replaced by per-IP and per-email limits on normalised (trim+lowercase) email; no enumeration (same answer for any email). Bearer tokens signed (requireSignature), so a DB leak alone does not yield usable tokens. Google: iss/aud/age/email_verified; Apple: iss/aud/exp.
- Sync / reports: Session gate runs before input; records keyed by the session's account, never input.
- CORS: no CORS on the API at all; only studio `/assets/*` sends `ACAO: *` without credentials. Admin and Sync answers no-store + CSP `default-src 'none'`, frame-ancestors none.
- Logs: pino formatter redacts token/email/password/secret/cookie/authorization/non-kind `code` at any depth, scrubs emails, 20+ char tokens, IPs and 6-digit codes in error text; DB errors show SQL placeholders only.
- Sentry: default integrations off, no user/request/headers/body/breadcrumbs, beforeSend + transaction processor strip them; only route pattern, status, scrubbed error, requestId tag.
- Trusted proxy: production refuses 0 hops; with 2 hops the client is taken only when the last hop is Cloudflare; EDGE_SECRET forces CF-Connecting-IP and refuses direct hits; IPv6 limited per /64.
- Admin client: no token in localStorage (only theme and currency).
- Studio: scrypt password, timingSafeEqual, 10 sign-ins/min per IP, hashed session tokens.

#### Personal data the backend stores

- accounts: email, created/updated, emailVerified, (name column empty).
- sign_in_methods: Google `sub` / Apple `sub` per Account.
- sessions: token (signed form needed to use), expiry, times; ip/user agent empty.
- sign_in_codes: email + SHA-256 of the code + tries (swept after expiry).
- sign_in_code_editions: email + edition, kept indefinitely (F1).
- user_records: everything Sync keeps (favourites, collections, marks, streak, XP, name if given, settings).
- mistake_reports: entry, type, free comment, app/content version, account_id while the Account exists.
- action_log: Admin user emails; deleted Account id + email + createdAt when the owner deletes one.
- admin_users / admin_sessions / admin_sign_in_codes / recovery_codes / agent_tokens: admin-side, hashed secrets, TOTP secret sealed in the vault.
- rate_limits: HMACs of email/IP keys, at most a day. sign_in_counts, counters, collection_links: no personal data (a collection name may contain what a reader typed).

#### Sent to third parties by the backend

- ZeptoMail (Zoho): recipient email, sign-in code, Edition name (reader); admin email + code (admin).
- Apple: authorization code + client secret on revocation; key fetches for token checks.
- Google: key fetches only (no user data sent).
- Sentry: scrubbed error name/message/frames + requestId; 20 % of requests as route pattern + status + time.
- PostHog: backend only reads (HogQL); admin queries carry Install ids/edition ids, no account data.
- Cloudflare: sees every request's IP (proxy); backend reads Web Analytics totals via GraphQL.
- Telegram: owner alerts (metrics only) and studio posts; not in the policy's processor list, but no reader data found in them.
- Railway (host) / Neon (DB): all of the above at rest/in transit.
- Also GitHub, Expo EAS, NBU, Railway usage API, R2: no reader data.

### Legal pages vs real data flows (origin/main af4c886, 2026-12-10)

Scope: editions/uk/legal/privacy.md (dated 6 Dec 2026), editions/uk/legal/terms.md (28 Nov 2026), apps/site, apps/mobile config + SDKs, apps/backend, packages/core.
No English version exists (only `uk`), so no UK/EN disagreement is possible. No App Store privacy label / App Privacy answers / privacy manifest doc exists anywhere in the repo (grep over docs, apps, editions: no hits), so the label can only be derived (see the end).

#### Findings

##### F1. `pickAnswered` sends the exact Entry id to PostHog; the policy says game/quiz events never say which entry

- Code: packages/core/src/analytics/analytics.ts:95-101 (`entryId`, `options` = Entry ids, `chosen`, `right`); switch on in editions/uk/edition.json:146 (`"analyticsPickAnswers": "on"`); mapped at analytics.ts:225. Added 2026-12-08 (c134fb3), after the policy date.
- Policy: privacy.md:95 («…якого виду запис, якої він рідкості й з якої категорії, а не який саме»), privacy.md:96 (game events name only mode, duration, rounds, wins). pickAnswered (Games, Yesterday quiz, Due quiz) is not listed at all.
- Scenario: every answered pick round sends, keyed by the persistent Install id, which word was asked and which wrong option was chosen; the policy denies this.
- Severity: wrong behaviour (disclosure). Confidence: high.

##### F2. PostHog events the policy does not list

- Code: analytics.ts:120-124 `moodChosen`/`moodUnpicked`/`moodSkipped` (behind `analytics` alone, sent); :165-167 `sessionStarted`/`sessionEnded` with `durationSeconds` (edition.json:139 on); :174 `featureUsed` (edition.json:140 on); :176 `searchNoResult` with `queryLength` (:141 on); :178 `notificationPermissionAnswered` (:142 on); :180 `npsAnswered` 0-10 (edition.json:143 off today, but a remote Feature Switch Rule can turn it on without a release); posthog-analytics.ts:78 every event also carries `variant_<feature>` (A/B Variants) and :80 writes the questionnaire answer as a PostHog person property on the Install id.
- Policy: privacy.md:88-101 is the full list of «застосунок надсилає подію, коли ви…»; none of mood, visit length, feature use, search-miss length, notification-permission answer, NPS score or experiment variants appear; person profile not mentioned.
- Severity: wrong behaviour (disclosure), minor in substance. Confidence: high.

##### F3. Daily Mood check-ins are synced to the server but missing from the policy's sync list and from the data export

- Code: packages/core/src/mood/records.ts:15-20 (`mood.<date>` unmarked = synced by last write wins; user-state-record.ts:33 «unmarked records sync»); strings.json:1547-1549 «Як настрій?». Also synced and unlisted: `history.` with seenAt (saved/records.ts:32-41), `feed.seen.` (feed/records.ts:93), `wordOfTheDayArchive.` (saved/records.ts:13), `reviewAnswered.` (knowledge/records.ts:40).
- Policy: privacy.md:48 enumerates what sync stores (no mood, no viewing history).
- Severity: wrong behaviour (disclosure of stored account data). Confidence: high.

##### F4. «Експортувати мої дані» omits synced data the server holds (right of access/portability)

- Code: packages/core/src/data-export/data-export.ts:29-42: export has name, settings, favorites, collections, history, knowledge marks, active days, XP, confirmed, game best. It leaves out mood check-ins, hidden entries, freezes/breaks, badges, daily goal, Word-of-the-Day archive, all of which sync to the server (privacy.md:48 lists hidden, freezes, badges, daily goal as stored).
- Policy: privacy.md:177 offers the in-app export as how you «отримати їх копію»; privacy.md:186 describes the file.
- Scenario: a signed-in reader asks for a copy; server-held data (mood, badges, hidden) is not in it.
- Severity: wrong behaviour. Confidence: medium (policy text of :186 is accurate about the file itself; the gap is vs the right promised at :177).

##### F5. Deleted Accounts survive in the staging Neon branch far beyond "6 hours"

- Code/docs: .github/workflows/staging-reset.yml:3-4 and docs/adr/0168-...:18 — staging Postgres is a branch made from production `main`, and a reset restores it to production's head (full copy of `accounts`, `user_records`, emails). Resets are manual only (ADR 0168:21), so a copy lives until the next reset, served by a running backend at staging.slovoapp.org.
- Policy: privacy.md:173 «після видалення Акаунта SLOVO його дані ще до 6 годин лишаються в цій історії, а потім зникають назавжди»; staging is not mentioned.
- Severity: data retention / wrong behaviour (legal). Confidence: high on the mechanism; whether a reset has happened since real Accounts existed is not visible from the repo.

##### F6. Neon restore window "6 hours" is unverified and likely wrong for the Launch plan (doubtful)

- docs/adr/0168-...:18 says the project is on Neon's Launch plan; ADR 0099:15 relies on point-in-time restore. Nothing in the repo sets the history retention. Neon's Free plan default is 6 h; paid plans default to a longer window (commonly 1 day, up to 7).
- Policy: privacy.md:173 «Neon зберігає історію її змін 6 годин».
- Severity: minor/legal. Confidence: low — DOUBTFUL, check the Neon console setting.

##### F7. Expo (EAS Update) is an unnamed processor that receives a persistent per-install id and the IP

- Code: apps/mobile/app.config.ts:348-352 (`updates.url: https://u.expo.dev/<project>`, `checkAutomatically: 'ON_LOAD'`); expo-updates sends `EAS-Client-ID` (a stable install UUID) on every check: node_modules/.pnpm/expo-updates@58.0.21_*/node_modules/expo-updates/ios/EXUpdates/AppLoader/FileDownloader.swift:464,481.
- Policy: privacy.md:158-169 «Хто обробляє дані» lists Railway, Neon, ZeptoMail, Cloudflare, Sentry, PostHog only; privacy.md:34 says server requests are not tied to you; privacy.md:156 «не передає ваші дані іншим, окрім обробників, названих…».
- Scenario: every launch, regardless of the statistics switch, the phone sends Expo (US company) its IP plus a persistent install id.
- Severity: wrong behaviour (processor not named). Confidence: high.

##### F8. Admin users (not only the owner) see the email of signed-in reporters

- Code: apps/backend/src/admin/admission.ts:37,147 (`contentQueue.reports: read(PEOPLE)` where PEOPLE = owner + admin); apps/backend/src/content/content-queue.ts:118-125 joins `accounts.email` as `accountEmail` into the list.
- Policy: privacy.md:52 «Власник SLOVO може переглянути… Нікому іншому ці дані не показуються»; privacy.md:121 «так ми бачимо вашу пошту»; privacy.md:16 names only the owner.
- Severity: wrong behaviour (disclosure of who sees personal data). Confidence: medium-high (depends on whether invited Admin users exist; the role and invite flow do, admission.ts:57-59).

##### F9. Statistics sharing is on by default outside the EEA and asked first inside it; the policy never says so

- Code: packages/core/src/statistics/statistics-consent.ts:104-109 (`choice ?? consent?.asks() !== true` = default on unless asked), consent asked only for EEA region/time zone (same file, :56-70); `statisticsConsent` on in edition.json:138.
- Policy: privacy.md:64 and :18 describe only switching it off; no word on default state, the EEA prompt or the legal basis (consent vs legitimate interest). No legal bases or transfer mechanism (US processors: Sentry, PostHog, Cloudflare, Expo) anywhere in privacy.md.
- Severity: minor (legal completeness). Confidence: high on code, legal weight doubtful.

##### F10. Native (iOS) crash events may carry Sentry's installation id as `user.id` (doubtful)

- Code: apps/mobile/src/diagnostics/crash-reports.ts:51-77 strips `user` in JS `beforeSend`, but native crashes captured by sentry-cocoa are sent by the native SDK and do not pass through the JS `beforeSend`; sentry-cocoa fills a default user id from its installation id when none is set. Pods are not installed here, so not verified.
- Policy: privacy.md:144 lists crash report contents (error, app and OS version); the random install id is disclosed only for session signals (:146).
- Severity: minor. Confidence: low — DOUBTFUL.

##### F11. Rate-limit hashes can outlive "at most a day"

- Code: packages/server-core/src/account/sign-in-limits.ts:21,23 (windows of a full DAY); apps/backend/src/rate-limits.ts:17-18,38-41 ended windows are swept lazily, at most once an hour and only when a request arrives.
- Policy: privacy.md:50 «живуть щонайбільше добу й потім стираються»; privacy.md:136 same for counters.
- Scenario: a per-day key's row is kept 24 h + up to 1 h (longer if the backend is idle).
- Severity: minor. Confidence: high (small overrun).

##### F12. Site FAQ understates collection and misnames the policy

- apps/site/src/components/Faq.astro:18-19 «Які дані ви збираєте? — Лише те, що потрібно для акаунта й прогресу» vs privacy.md:84-107 (PostHog usage statistics), :142-148 (Sentry), :54-82 (counters, search words), and the site's own Cloudflare Web Analytics (apps/site/src/layouts/Base.astro:52-57).
- apps/site/src/components/Footer.astro:11 «Політика конфіденційності» vs page title «Політика приватності» (privacy.md:2,6) and in-app strings.json:324.
- Severity: minor. Confidence: high.

##### F13. Terms omit the operator and governing law; contact for terms is the privacy mailbox

- editions/uk/legal/terms.md:1-52 never names the operator (privacy.md:28 names ФОП Демиденко А. О.); terms.md:52 sends terms questions to privacy@slovoapp.org; no governing law/jurisdiction clause. terms.md:8 dated 28 Nov 2026, privacy.md:8 dated 6 Dec 2026 (consistent with their git history).
- Severity: minor. Confidence: medium (legal style, not a code mismatch).

##### F14. App Store privacy label / privacy manifest not recorded in the repo

- No `ios.privacyManifests` in apps/mobile/app.config.ts:420-440 and no doc of the App Privacy answers. RN/Expo pods ship their own manifests, so this is probably not a review blocker — DOUBTFUL.
- What the label must say, from the code: Linked to you — Contact Info: Email (accounts.email, schema.ts:66-69); Identifiers: User ID (account id / Apple-Google subject, schema.ts:86-99); User Content: other (mistake report comments with account, schema.ts:287-309; synced collections names); Usage data synced to the Account (favorites, marks, mood, history). Not linked — Identifiers: Device ID (PostHog Install id, Sentry install id, EAS-Client-ID, F7); Usage Data: Product Interaction (PostHog); Search History (search-not-found words, privacy.md:76-82); Diagnostics: Crash Data, Performance Data (Sentry). Tracking: none (no ATT key, no ad id) — consistent with privacy.md:22,153.
- Severity: minor (process gap). Confidence: medium.

#### Sub-areas found sound

- better-auth IP/UA tracking off (authenticator.ts:148; schema.ts:126-129) and the app request log has no IP (app-request-log.ts:34) — matches privacy.md:50.
- Google/Apple sign-in keep only email + subject, no name/photo/tokens (authenticator.ts:212-246; apple-sign-in-sheet.ts:40) — matches privacy.md:42-44; Apple token revoked on deletion.
- Account deletion cascades sessions, sign-in methods, user records; mistake reports set null; owner deletions logged (authenticator.ts:336-345, schema.ts:308) — matches privacy.md:52,121,192.
- Sentry JS config: no PII, no breadcrumbs, screenshots, view hierarchy or traces beyond app start (crash-reports.ts:160-185); backend Sentry strips request/user/breadcrumbs (sentry-reporter.ts:56-58) — matches privacy.md:144-148.
- PostHog: EU host, no replay, no lifecycle autocapture, GeoIP off, Install id not linked to Account (posthog-analytics.ts:30-37) — matches privacy.md:86,103.
- Processors and regions: Railway EU West Amsterdam (.railway/railway.ts:10), ZeptoMail EU (config.ts:453), PostHog EU — match privacy.md:162-167. Sentry DE region not verifiable (DSN in env).
- Site: only Cloudflare Web Analytics (cookieless) and theme in localStorage, no cookies or other trackers — matches privacy.md:165.
- No IAP/RevenueCat, no remote push token, no ATT — consistent with «безкоштовний» (terms.md:14) and privacy.md:153-155.
- Children/age: no age gate and none claimed (privacy.md:196-198); contact address identical in both pages.
