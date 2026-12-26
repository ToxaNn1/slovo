# Review: backend + entry points, feature/2834-android-release

Scope: `git diff origin/main...origin/feature/2834-android-release` for apps/backend, packages/contracts, packages/server-core, packages/language-pack, apps/admin, apps/site, editions/uk/legal, editions/uk/strings.json; plus apps/mobile/app.config.ts (intentFilters, scheme only), .railway/railway.ts, docs/deploy.md and the backend's .env.example. ADR 0239 read first. apps/studio* skipped. Line numbers are in the branch checkout.

Totals: blocker 0, important 2, nit 3.

Checked and found fine:
- HogQL injection: the platform filter goes through a Zod enum and a fixed `Record`; values stay bound parameters.
- Cache key: the source cache key includes `platform`.
- Old reader keys: `readerOf` still parses the old 5-part keys (platform reads as null).
- Edition strings: the changed schemas are not served to clients (they are bundled), so iOS 1.0.1 is not affected.
- `notification.wav` passes the new Android resource-name rule.
- `assetlinks.json`: correct JSON and content-type, served only when fingerprints are set, routed by Cloudflare `/.well-known/*` (deploy.md).
- The intent filter's `https://<domain>/<edition>/c/` matches the backend's Collection Link route.
- `ANDROID_CERT_FINGERPRINTS` is documented in .env.example and deploy.md, and its format is checked.
- No secrets in the diff.

## Blocker

None.

## Important

### 1. Railway IaC drops (or refuses) `ANDROID_CERT_FINGERPRINTS`, so assetlinks.json and verified App Links never go live
- Where: `.railway/railway.ts:39-80` (the production backend `env`). The new variable is missing there; it is read at `apps/backend/src/config.ts:102`.
- Why: the pinned `railway/iac` treats variables as managed by default. Its d.ts says: "`true` (the default): the file owns every variable on its services, so a variable on Railway must be declared, marked `preserve()`, or ignored". deploy.md:132 also says every backend variable in «Variables» is `preserve()`, and deploy.md:25 lists `ANDROID_CERT_FINGERPRINTS` there.
- Failure: the owner sets the fingerprints in Railway as deploy.md says. The next push to main runs the CI "Deploy to Railway" job, which applies railway.ts and removes the undeclared variable (or fails the apply). The backend restarts with `[]`, so `/.well-known/assetlinks.json` returns 404. Android's `autoVerify` then fails, and every Collection Link opens in the browser instead of the app.
- Fix: add `ANDROID_CERT_FINGERPRINTS: preserve()` to the production backend env. Optionally add a `railway-definition.test.ts` check that every key of `ServerVariablesSchema` the production backend reads is declared.

### 2. [iOS] The platform filter's fallback reads `$os`, which the PostHog React Native SDK does not send, so every iOS 1.0.1 event counts as "no platform"
- Where: `apps/backend/src/analytics/posthog-client.ts:47` (`PLATFORM_OF_EVENT`) and `:87` (`READER_KEY`).
- Why: posthog-react-native 4.87.3 sets `$os_name` (`native-deps.js`: `properties.$os_name='Android'` / `OptionalExpoDevice.osName`) and never `$os`. `$os` is a posthog-js (web) property, and PostHog's ingestion does not derive it for mobile events. The repo's own reads already use `$os_name` for mobile (posthog-client.ts:146, :352). Per ADR 0239, iOS 1.0.1 users keep running a build without `platform` until 1.0.2 ships. Their events have neither `platform` nor `$os`, so the expression is NULL.
- Failure:
  - In Аналітика, platform = iOS shows about 0 on every PostHog card, and Android about 0 before launch.
  - `ReaderCounts.activeByPlatform` reports `{ios: 0, android: 0}` while `unregisteredAtLeast` shows real users.
  - Безпека's anonymous readers show «—» for every current iPhone reader.
  - The owner gets a wrong iOS/Android split exactly while comparing the two at launch.
  - The fake PostHog in tests fills `$os`, so the tests stay green.
- Fix:
  - Fall back to `$os_name` (and keep `$os` if wanted): `lower(coalesce(nullIf(toString(properties.platform),''), nullIf(toString(properties.$os_name),''), toString(properties.$os)))`. Do the same in `READER_KEY`'s second `argMaxIf`.
  - Update the comments in contracts/api/admin.ts:133, ports.ts:272 and ADR 0068's line, and make the fake's legacy events carry `$os_name`.
  - Before merging, confirm with one HogQL query in PostHog (`SELECT properties.$os, properties.$os_name FROM events LIMIT 5`).

## Nit

### 3. The Collection Link page varies by User-Agent without `Vary: User-Agent`
- Where: `apps/backend/src/app-collection-link-pages.ts:105-108`.
- Failure: today the HTML is not cached (no cache-control, and Cloudflare skips HTML by default). If a cache rule or `cache-control` is added later, an Android visitor's version (Google Play link) can be served to iPhones, or the reverse.
- Fix: set `Vary: User-Agent` on this response, or `cache-control: private, no-store`.

### 4. `GOOGLE_CLIENT_IDS` docs in .env.example and config.ts still say iOS client id only
- Where: `apps/backend/.env.example:31-33` ("the iOS client id of each app") and `apps/backend/src/config.ts:85-87`.
- Context: Android signs in with the web client id (`apps/mobile/src/account/device-account.ts:30-32`), so the token's `aud` is the web client id. deploy.md:24 is already correct.
- Failure: someone setting up from .env.example (staging, local dev) lists only the iOS id. Every Android Google sign-in then fails the audience check, with no hint why.
- Fix: say "the iOS client id and the web client id (the audience of Android's tokens)" in both places.

### 5. Android visitors are still shown the TestFlight line while `onGooglePlay` is false
- Where: `apps/backend/src/collection-links/collection-page.ts:173-177`.
- Failure: until the Play launch, an Android visitor (for example a Play closed tester opening a link in the browser) reads that SLOVO installs through TestFlight, which is iOS-only. This is the intended behaviour per the tests, so a wording nit only.
- Fix: optionally show no store line to Android while `onGooglePlay` is false.
