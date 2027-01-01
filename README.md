# SLOVO

SLOVO helps people discover, learn and share rare words of a single language. The first app is the **UA Edition**: a vertical Feed of Rare Words with stress marks and definitions, Corrections of common non-standard phrases, a Game, a home-screen widget and optional sync across devices.

> Status: 1.0 has been live in the App Store since 2026-12-15 (https://apps.apple.com/app/id6839821318); 1.0.1 is next. See the [master spec](https://github.com/ToxaNn1/slovo/issues/1) and the milestones for the roadmap.

## The factory idea

SLOVO is built as a factory, not as one app.

- The **Core** holds all language-agnostic behaviour and screens. It knows nothing about Ukrainian.
- An **Edition** is one language inside the one SLOVO app (ADR 0065). It is the Core plus a **Language Pack** (words, categories, UI strings, language traits), Feature Switches, design tokens and Decor.
- A new language means a new Edition folder. The Core does not change. Editions extend the Core only through Feature Switches, Extension Points and Decor ([ADR 0006](docs/adr/0006-editions-extend-core-only-through-extension-points.md)).

The vocabulary used here and in the code is defined in [`CONTEXT.md`](CONTEXT.md).

## Repo map

| Path                     | Role                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile`            | The one Expo app; it bundles the AppConfig's `defaultEdition` (`app/app.json`).                                     |
| `apps/widget`            | The native SwiftUI home-screen widget, linked into the iOS project at prebuild.                                     |
| `apps/backend`           | The API: the HTTP shell, the adapters and the composition root of the backend.                                      |
| `apps/site`              | The Astro site on Pages: the landing and the legal pages.                                                           |
| `apps/admin`             | The Owner admin: a Vite app the backend serves built at `/admin`.                                                   |
| `apps/video`             | The landing's videos, made with Remotion.                                                                           |
| `packages/core`          | Pure TypeScript domain logic (no React, no React Native).                                                           |
| `packages/ui`            | Screens, components, design tokens and Decor.                                                                       |
| `packages/contracts`     | Zod schemas for Entries, the Edition config and the Language Pack.                                                  |
| `packages/server-core`   | The backend's rules and ports (no HTTP, no SQL, no language).                                                       |
| `packages/content-rules` | Content rules as pure functions, shared by the build, the CLI and the backend.                                      |
| `packages/language-pack` | Builds an Edition's content into a read-only SQLite Language Pack and reads packs back.                             |
| `packages/config`        | Shared TypeScript, ESLint and Prettier configuration.                                                               |
| `editions/<edition>`     | One folder per Edition: configuration, strings, design tokens, Decor, seed snapshot, assets, legal pages.           |
| `tools/sourcing`         | Dev-only tool that drafts Entries from goroh.pp.ua for human review and picks Lemmas (`pnpm source:*`).             |
| `tools/content`          | Dev-only CLI that writes Entries through the content write API and checks drafts (`pnpm content`).                  |
| Studio                   | `apps/studio`, `apps/studio-render`, `packages/studio-scenes`: deprecated and postponed (see `CLAUDE.md`).          |
| `docs/`                  | ADRs in `docs/adr/`, design boards in `docs/design/`, agent guides in `docs/agents/`, the Office in `docs/office/`. |

## Documents

- [`CONTEXT.md`](CONTEXT.md): the domain glossary.
- [`docs/adr/`](docs/adr/): architecture decision records; `pnpm adr:index` prints the index of every number.
- [`docs/deploy.md`](docs/deploy.md): the Deployment on Railway, its container image and every variable it reads.
- The steps only the owner takes, by version, are the Owner checks in the admin's Розробка; an agent adds one with `pnpm admin check add <version> <text>`.
- [Master spec, issue #1](https://github.com/ToxaNn1/slovo/issues/1): product vision and the roadmap; each version's spec and tickets hang under its milestone.
- `editions/<edition>/legal/`: the Edition's privacy policy and terms, which Cloudflare Pages publishes at `https://<domain>/<edition>/<page>`, the AppConfig's `domain`, on every change on `main` (ADR 0065, `docs/deploy.md`).
- [`CLAUDE.md`](CLAUDE.md): the guide for coding agents (`AGENTS.md` points to it).

## Run the UA Edition on the simulator

The native app is a development build made locally for the iOS Simulator; EAS Build makes the device, TestFlight and App Store builds ([ADR 0226](docs/adr/0226-native-builds-run-locally-eas-ships-to-devices-and-stores.md)). The JavaScript runs locally against it, served by Metro with fast refresh, so day-to-day work never waits for a cloud build.

Every build is the one app (ADR 0065) and bundles the AppConfig's default Edition (`defaultEdition` in `app/app.json`); no command names an Edition. The app name, bundle id, icon and splash come from the AppConfig, and the locale, fonts and notification sound from `editions/<edition>/`: the fonts are every file in the Edition's `assets/fonts/`; the Core brings none (ADR 0006), and the native splash is a plain colour per Theme from `decor/splash.json`. An Edition without a splash gets the Core's plain one. Once the JavaScript runs, the app's splash takes over from the native one with the Edition's wordmark and tagline.

You need the Node version in [`.nvmrc`](.nvmrc), pnpm, Xcode with an iOS Simulator (iOS 17 or later) and membership of the Expo organization `slovo-app`. The commands below run the Expo CLI through `npx`, so it needs no global install.

1. Install the dependencies and build the Language Pack from the backend's content snapshot; with no backend running, `--snapshot editions/uk/seed-snapshot.json` builds it from the seed snapshot (`pnpm dev` does both steps for you). Rebuild the pack whenever the content changes; Metro picks up the new file. The build prints the content report; the content targets in `editions/<edition>/edition.json` block nothing, the admin shows their misses.

   ```sh
   pnpm install
   pnpm build:pack uk --snapshot editions/uk/seed-snapshot.json
   ```

2. Make the development build locally. It is needed once, and again only after a native change: a new native module, an Expo SDK upgrade, or a new name, bundle id, icon, font, splash or notification sound. From `apps/mobile`, `npx expo prebuild` writes the native project, then `npx expo run:ios` (or `xcodebuild`) builds it and installs it on the booted simulator (ADR 0226). EAS builds only device, TestFlight and App Store builds, on the owner's word.

3. Start Metro, then open SLOVO on the simulator. The one Metro runs on port 8082: `pnpm dev` from the repo root starts it with the backend, or `pnpm start --port 8082` from `apps/mobile` starts Metro alone; pressing `i` in the Metro terminal opens the app for you. Give the smoke flow the same port (step 5).

   ```sh
   pnpm start --port 8082
   ```

   The app draws itself with the Edition's design tokens (`editions/<edition>/tokens.json`) and Decor (`editions/<edition>/decor/decor.json`). To check the Core's neutral look instead, start Metro with `SLOVO_CORE_TOKENS=1 pnpm start --clear`, and drop the variable (with `--clear` again) to go back.

4. Check the result. The tabs read as `tabs.*` in `editions/uk/strings.json` (Стрічка, Теми, Ігри, Збережене, Профіль), each behind its Feature Switch. Home behind «Стрічка» is the Dashboard, which opens the Feed, one card per screen:
   - Each local day opens on its Word of the Day, badged «Слово дня · 12 жовтня». Swipe up for the next card and down to go back; a hint says so on the first launch only.
   - A Word card shows the Lemma with its Stress marks, the part of speech, the Definition, an Example, Synonyms, register and Category chips, and «Детальніше» for the rest. The speaker button reads the Lemma aloud with the device's Ukrainian voice, or explains how to get one.
   - About every fifth card is a Correction («Так часто кажуть → Українською краще»), and about every seventh an Idiom («бити байдики» → «ледарювати») or a place name.
   - A card that stays on screen for 0.5 s is Seen and doesn't come back in the same Cycle. Once everything is Seen, the end-of-Cycle card says so, and the next swipe starts a new Cycle. The Feed reopens on the last card the same day.
   - While the Language Pack opens, the Feed shows a skeleton card with the divider being stitched; if the pack can't be opened, a local error state («Нитка урвалася») offers to try again.

   Settings offers the Theme (System, Light or Dark) and the Text size («Як у системі», «Більший», «Найбільший») with a live preview. The choices are kept on the device in a user-state database apart from the Language Pack, and System follows the iOS appearance. The Game tab opens the mode screen of the Game: «Вгадай слово» plays 15 Rounds with 5 Lives to a win or a loss.

   With Reduce Motion on (Settings › Accessibility › Motion), the cards cross-fade in 200 ms instead of sliding, and the loading skeleton holds still. With VoiceOver, every card element, chip and button has a label, the Lemma's Stress is spoken («наголос на а»), and the actions «Наступний запис» and «Попередній запис» on the Lemma and the Definition stand in for the swipes. The app needs no network: the Language Pack ships inside the app and is opened read-only. At launch the app checks that the native app, the JavaScript bundle and the Language Pack are of the same Edition, and shows its load-failed screen when they are not. [Verify the app with networking off](#verify-the-app-with-networking-off) by hand once per release candidate.

5. Run the smoke flow with [Maestro](https://maestro.mobile.dev) from `apps/mobile` while Metro is running. It is a local check and does not run in CI. It walks the core flow: launch, the Word of the Day badge, a swipe to the next card and back, the Pronunciation button, Settings with the Dark Theme and font size L, the Feed again, and a relaunch that keeps all of it and the day's Word. On a new simulator it also closes the development client's menu when it opens over the app. `apps/mobile/maestro/smoke.yaml` only launches the app and calls one subflow per feature from `apps/mobile/maestro/flows/`, so a feature edits its own file. A fresh install opens the onboarding over the Feed, so the flow's opening step skips it; the onboarding's own subflows run last, each from a cleared app state.

   ```sh
   pnpm test:smoke
   ```

   Every setting of the flow has a default that `-e` overrides: `METRO_URL` (default `http://localhost:8081`, given as a plain URL), `APP_ID` (default `app.slovo.uk`) and `SCHEME` (default `slovo`). For Metro on another port:

   ```sh
   pnpm test:smoke -e METRO_URL=http://localhost:8162
   ```

   The full app pass, every screen route with a screenshot each, is `pnpm app-pass` from the repo root (ADR 0226), on the owner's command or before a release.

   The defaults live in JavaScript in the flow rather than in its `env:` block, because Maestro lets a flow's `env:` win over `-e`.

   The sync flow also reaches the backend (the one Metro was started against, step 8) at `API_URL`, default `http://localhost:8787`. With the backend on another port, add it: `pnpm test:smoke -e METRO_URL=http://localhost:8162 -e API_URL=http://localhost:8788`.

   `smoke.yaml` runs two halves in a row: `smoke-1.yaml` (from the launch to the Collections, no backend) and `smoke-2.yaml` (History, the Mix, hiding, notifications, `account.yaml` and `sync.yaml` with the backend, then the flows from a fresh install). Together they call each flow of `flows/` once. To run them at once, on two booted simulators with the development client, both against the one Metro and one backend, use `pnpm smoke:halves`:

   ```sh
   pnpm smoke:halves --device <udid> --device <udid> --api 8795
   ```

   The first `--device` is half 1, the second half 2; the one Metro must already run on port 8082, where `pnpm dev` starts it (`--metro <port>` names another), started with `EXPO_PUBLIC_SLOVO_API_URL` pointing at the backend (`pnpm dev` does that). The script passes `-e METRO_URL=…` and `-e API_URL=…` to Maestro, takes the machine-wide lock `/tmp/slovo-maestro.lock` once for both halves, waits while another run holds it, and ends with a list per half of the flows that passed, the one that failed and the ones not run after it. Its raw Maestro output stays in a temporary folder whose path it prints. It boots and shuts down nothing. `JAVA_HOME` defaults to `/usr/local/opt/openjdk@17` when it is unset and that folder exists.

## Verify the app with networking off

The UA Edition must work offline (ticket #6). No automated check covers this yet, so run it by hand on the simulator. The iOS Simulator shares the Mac's network, and Metro on `localhost` keeps working without it.

1. Do steps 1 to 3 above, so that the development build is installed and Metro is running.
2. Turn off Wi-Fi and unplug Ethernet on the Mac. Check that the network is down, e.g. `ping -c 1 1.1.1.1` fails.
3. Force-quit SLOVO in the simulator, then open it again and connect to Metro on `localhost:8082`.
4. Run `pnpm test:smoke` from `apps/mobile`, or check by hand that the four tabs show and the Feed shows a Word with its Stress mark and Definition and swipes to the next one.
5. Look for network errors in the Metro log. There must be none.

A development build still needs Metro, so this does not prove that a release build starts with no connection; repeat the check on a TestFlight build of each release.

## Check the bundle with Expo Atlas

No test or CI job looks at what goes into the app's JavaScript bundle. [Expo Atlas](https://docs.expo.dev/guides/analyzing-bundles/) shows it in the browser: every module, its size and who imports it. Run it by hand before each EAS build and when a change adds a runtime dependency to `apps/mobile` or to a package it imports. It needs no simulator and no backend; `expo-atlas` is a devDependency of `apps/mobile`.

1. Build the Language Pack once (`pnpm build:pack uk`), then export the production bundle with Atlas on, from `apps/mobile`:

   ```sh
   EXPO_ATLAS=true npx expo export --platform ios
   ```

   The export writes the bundle to `apps/mobile/dist/` and Atlas's data to `apps/mobile/.expo/atlas.jsonl`; git ignores both. Each export starts a fresh `atlas.jsonl`.

2. Open it: `pnpm exec expo-atlas .expo/atlas.jsonl` (still in `apps/mobile`) serves Atlas on `http://localhost:3000` and opens the browser.
3. Look for:
   - **The largest modules.** Sort by size and ask whether each big one earns its place, and whether a dependency pulls in more than the part the app uses. Compare the total with the previous check; a jump needs a reason.
   - **Node-only or development code.** Nothing from `node_modules` that only runs in Node (`node:` built-ins, `fs`, polyfills for them), and nothing that belongs to tests or tooling: Vitest, Jest, Testing Library, ESLint, `@slovo/core/testing` and its fakes, `tools/`.
   - **The Core pulling in what it should not.** Nothing that `packages/core` imports, directly or through a dependency, is React, React Native, Expo or Node ([ADR 0065](docs/adr/0065-one-app-with-editions-inside-and-the-ua-edition.md), [ADR 0006](docs/adr/0006-editions-extend-core-only-through-extension-points.md)). ESLint bans these imports in the Core's own files; Atlas shows what arrives through its dependencies. And nothing from the backend in the app at all: `@slovo/server-core`, Hono, SQL drivers.

   Anything wrong goes into a ticket before the build.

Atlas also runs beside Metro for a development build: start with `EXPO_ATLAS=true pnpm start` in `apps/mobile`, press `shift+m` and open **expo-atlas**. A development bundle holds development code on purpose, so judge size and leaks on the export above.

## Sign in with Google

The app signs in with Google through Google's own native sheet ([ADR 0047](docs/adr/0047-one-account-per-email-whatever-the-sign-in-method.md)); the backend verifies the identity token it gets. Both need SLOVO's OAuth client ids at Google, which come from the environment and never the repository. Without them «Увійти через Google» stays hidden and the backend refuses Google sign-ins.

1. In the [Google Cloud console](https://console.cloud.google.com/), pick or create the project for SLOVO and set up its **OAuth consent screen** (Google Auth Platform → Branding): the app's name, a support email, and the privacy policy and terms addresses. While it is in testing, only the test users listed there can sign in; publish it before the beta.
2. **The iOS client id.** Google Auth Platform → Clients → Create client, type **iOS**, with the Edition's bundle id (`app.slovo.uk` for the UA Edition). Google shows its client id, `…apps.googleusercontent.com`. One for the app's bundle id.
3. **The Web client id.** Create a client of type **Web application**; it needs no origin or redirect. Android asks Google for identity tokens with it, so they name the web client id as their audience; the iOS sheet's tokens name the iOS client id.
4. **The Android clients.** Create a client of type **Android** for each certificate that signs an Android build, all with the Edition's package name (`app.slovo.uk`) and the certificate's SHA-1 fingerprint: the debug keystore of local builds (`./gradlew signingReport` in `apps/mobile/android`), EAS's upload key (`eas credentials`, Android), and Google Play's app signing key (Play Console → Test and release → App integrity). The app never names them: Google recognises the app by its package name and certificate, and a build signed by a certificate without a client fails to sign in as unexpected.
5. **The app.** Build with the iOS client id in `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and the web client id in `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: as EAS environment variables of the build's profile, or in the shell for a local build. iOS reads only the first, Android only the second. The app config adds Google's sign-in SDK with its iOS URL scheme, the iOS client id reversed (`com.googleusercontent.apps.…`), and refuses an id that is not one for iOS. A build without the platform's id still holds the SDK but hides the button there. On a phone without Google Play services a Google sign-in fails with the ordinary sign-in problem message.
6. **The backend.** Put the iOS client id, the web client id, and every other one a client signs in with, in `GOOGLE_CLIENT_IDS`, comma-separated ([Run the backend](#run-the-backend)). The backend refuses a token whose audience is not on the list. The Android clients never appear there.

## Run Maestro in CI

The workflow **Maestro** ([`.github/workflows/maestro.yml`](.github/workflows/maestro.yml), [ADR 0226](docs/adr/0226-native-builds-run-locally-eas-ships-to-devices-and-stores.md)) builds the development client for the iOS Simulator on a GitHub macOS runner, without EAS, and runs `apps/mobile/maestro/launch.yaml` against it with Metro and the backend. It starts by hand only: on GitHub, **Actions → Maestro → Run workflow**, pick the branch, or `gh workflow run maestro.yml --ref <branch>`. The first run after a native change builds the app (pods and `xcodebuild`); later runs take the built app from the cache, keyed by the native inputs, and skip the build. Each run uploads the artifact `maestro-launch`: Maestro's output and JUnit report (`maestro/`, `report.xml`), a screenshot of the simulator at the end (`simulator.png`), and the logs of the build (`xcodebuild.log`, only when it built), Metro (`metro.log`) and the backend (`backend.log`). Download it from the run's page or with `gh run download <run id> --name maestro-launch`. On a failure, read Maestro's screenshots and `maestro.log` in `maestro/` first.

## Run the backend

The backend serves every Edition from one deployment ([ADR 0030](docs/adr/0030-the-backend-is-a-factory-too.md)). It runs on the Mac with Node; Postgres 18 and Mailpit run in Docker. You need Docker Desktop running.

`pnpm dev` does steps 1–4 below and starts Metro pointed at the backend, in one terminal (see [Commands](#commands)). The steps are here for doing them one by one.

1. Start the local services from the repo root. They are started once per machine and shared by every worktree: the Compose project is always `slovo`, so a second worktree finds the running containers. The data stays in the `slovo_postgres` volume.

   ```sh
   docker compose up --detach --wait
   ```

   | Service              | Address                                        | Move it with          |
   | -------------------- | ---------------------------------------------- | --------------------- |
   | Postgres             | `postgres://slovo:slovo@localhost:55432/slovo` | `SLOVO_POSTGRES_PORT` |
   | Mailpit, web page    | <http://localhost:8025>, every email sent      | `SLOVO_MAILPIT_PORT`  |
   | The backend (step 4) | <http://localhost:8787>                        | `PORT` in `.env`      |

   Postgres is published on 55432, not on its default 5432, which other projects on the machine may hold; Mailpit keeps its own ports, and the backend takes 8787, the address the app expects in development. To move one, set its variable when you start the services, e.g. `SLOVO_POSTGRES_PORT=55433 docker compose up --detach --wait`, and change the URL in `.env` to match (`MAILPIT_URL` for Mailpit's web page). `docker compose stop` stops the services and keeps the data.

2. Copy the example environment and fill it in. The server reads it at start and refuses to start, naming the variable, when one is missing or wrong. It refuses the example's `AUTH_SECRET` too, which anyone can read: put your own, made with `openssl rand -base64 32` (`pnpm dev` puts one itself). `GOOGLE_CLIENT_IDS` holds SLOVO's OAuth client ids at Google, comma-separated, for Sign in with Google ([ADR 0047](docs/adr/0047-one-account-per-email-whatever-the-sign-in-method.md)); left empty, the backend refuses Google sign-ins as switched off. The repository holds no real id. `SENTRY_DSN` is the DSN of the backend's project at Sentry: the backend reports each unexpected failure (500) there, with no personal data (no email, IP address, token, Sign-in code, headers or body), and never a refused request (4xx); left empty, it reports nothing. The repository holds no real DSN. The sign-in emails go to Mailpit's send API (`MAILPIT_URL`, default <http://localhost:8025>) while `ZEPTOMAIL_TOKEN` is unset; on a host, set it, the Send Mail token of ZeptoMail's Mail Agent, and `MAIL_FROM`, the sender's address. With `NODE_ENV=production` the server refuses to start without them, naming each. `.env` stays out of git.

   ```sh
   cp apps/backend/.env.example apps/backend/.env
   ```

3. Run the migrations. The server never runs them itself. A change of the schema in `apps/backend/src/database/schema.ts` becomes a new migration with `pnpm --filter @slovo/backend db:generate`, which is reviewed as SQL in the pull request. Migrations only go forward: a shipped one is never edited, and a fix is a new one.

   ```sh
   pnpm --filter @slovo/backend db:migrate
   ```

4. Start the backend in watch mode and check it. `/health` answers 200 with the name of the last migration while the database answers and has run every migration, and 503 otherwise. The logs are JSON lines on stdout, each with the request's `x-request-id`; emails, codes and tokens are redacted. On SIGTERM (and Ctrl-C) the server stops taking requests, finishes those in flight and closes its database pool.

   ```sh
   pnpm --filter @slovo/backend dev
   curl -i http://localhost:8787/health
   ```

   The API lives under `/v1`, described once by the contract in `packages/contracts` ([ADR 0031](docs/adr/0031-the-api-only-grows-within-a-version.md)). Read it at <http://localhost:8787/docs> (the OpenAPI document is `/docs/openapi.json`) or call it with curl. The backend serves every Edition it finds in the Edition folders at start (`EDITIONS_DIR`).

   ```sh
   curl -i 'http://localhost:8787/v1/editions/uk/content/latest?packFormat=1'
   ```

   The app reaches the backend at the address in `EXPO_PUBLIC_SLOVO_API_URL`, or at `http://localhost:8787` when it is unset; the iOS Simulator reaches the Mac's localhost. Expo writes the value into the bundle, so set it when you start Metro, e.g. `EXPO_PUBLIC_SLOVO_API_URL=http://localhost:8788 pnpm start --clear`. A release build, any EAS build profile whose name does not start with `development`, refuses to configure without an `https://` address in `EXPO_PUBLIC_SLOVO_API_URL`. `EXPO_PUBLIC_SENTRY_DSN` is the DSN of the app's project at Sentry, set in the build's environment: the app reports its crashes, unhandled errors and the errors it logs (each failure once per launch, at most 10) there, with no personal data (no user, email, IP address, Account id or breadcrumbs, no tracing or session replay); left unset, it starts no Sentry and reports nothing. The repository holds no real DSN.

   To sign in by hand, ask for a Sign-in code, read it in Mailpit at <http://localhost:8025>, then send it back for a Session's token, which `/v1/account/me` takes as `Authorization: Bearer <token>`:

   ```sh
   curl -i -H 'content-type: application/json' -d '{"email":"anna@example.com","editionId":"uk"}' http://localhost:8787/v1/account/sign-in-codes
   curl -i -H 'content-type: application/json' -d '{"email":"anna@example.com","code":"123456"}' http://localhost:8787/v1/account/sessions
   ```

   With the token, a device's Sync pushes changes of its records and pulls the Account's records in the Edition after its cursor ([ADR 0041](docs/adr/0041-offline-first-sync-opaque-records-and-the-clients-change-time-wins.md)). A change time is in milliseconds since 1970, a `null` value is a tombstone, and a change replaces the record kept only when its change time is later. A key has at most 200 characters, a value at most 8 KB of JSON, an Account at most 20 000 records in an Edition (`TOO_MANY_RECORDS` past it), and a Session at most 120 Sync requests in 10 minutes:

   ```sh
   curl -i -H 'authorization: Bearer <token>' -H 'content-type: application/json' -d '{"changes":[{"key":"favorites.<entry id>","value":"2026-10-18T09:00:00.000Z","changedAt":0}]}' http://localhost:8787/v1/editions/uk/records
   curl -i -H 'authorization: Bearer <token>' 'http://localhost:8787/v1/editions/uk/records?after=0'
   ```

5. Run the backend's tests. Each run makes a database with a random name on the local Postgres, runs the migrations on it and drops it at the end, so runs in parallel worktrees never meet. The tests call the backend through the API's client built from the contract, the one the app uses, with its fetch pointed at the backend in process, so no port is opened. When Postgres is not reachable, the run stops and asks you to start Docker. `pnpm test` from the root runs them with every other package's; CI runs them in the job "Backend" on a Postgres 18 service, after running every migration on an empty database. `DATABASE_URL` names another Postgres server for the tests.

   ```sh
   pnpm --filter @slovo/backend test
   ```

6. Build the Language Pack from the local backend's content snapshot; content reaches the app as Patches (ADR 0090).

   ```sh
   EXPO_PUBLIC_SLOVO_API_URL=http://localhost:8787 pnpm build:pack uk
   curl -i 'http://localhost:8787/v1/editions/uk/content/patch?since=0&patchFormat=1'
   ```

7. Turn a feature off in an Edition remotely, in an emergency, without a build ([ADR 0089](docs/adr/0089-remote-feature-switches-turn-features-on-and-off-by-rules.md)). The Kill switch keeps a Rule that turns the feature off for everyone, with the reason given, in the database `DATABASE_URL` names; the Owner admin (`/admin`, «Свічі») sets the other Rules and the force-update minimums, and removing the Rule there gives the feature back. `edition.switches` serves the Rules and minimums with an ETag and the backend's date. The app asks for them at launch, each time it returns to the foreground and every two minutes while it runs, works out each feature on the device from the first matching Rule, so the feature leaves every screen without a restart, and offline it keeps the last answer it knew. A Rule never turns on a feature the Edition makes unavailable. The command refuses an Edition the backend doesn't find, a feature name the Feature Switches schema doesn't know and no reason.

   ```sh
   pnpm switches off uk game --reason "The Game crashes on launch"
   curl -i 'http://localhost:8787/v1/editions/uk/switches'
   ```

8. Run the sync flow, which shows a change from a second device reaching the app ([spec #378](https://github.com/ToxaNn1/slovo/issues/378)). `flows/sync.yaml` signs in through Mailpit, hearts an Entry, waits on the Favorites list while a script (`maestro/second-device.js`) signs in to the same Account through the API as a "second device" and hearts another Entry, sends the app to the background and back, and expects the Entry on the list without a restart. It then expects the status line under the email of the SLOVO ID screen, «Синхронізовано сьогодні о …». It needs steps 1 to 4, a Metro started against that backend (`EXPO_PUBLIC_SLOVO_API_URL`) and the app installed on a simulator. It is a subflow of `smoke.yaml`, after `flows/account.yaml`, so `pnpm test:smoke` runs it. The script reaches the backend at `API_URL` (default `http://localhost:8787`) and Mailpit at `MAILPIT_URL` (default `http://localhost:8025`); pass them like `METRO_URL`, e.g. `pnpm test:smoke -e METRO_URL=http://localhost:8174 -e API_URL=http://localhost:8794`. To run the flow alone, launch the app as `smoke.yaml` does and call `flows/sync.yaml` from a file of your own.

## Commands

All commands run from the repo root. CI runs `lint`, `typecheck`, `deps` and `test` on every pull request, and `main` takes changes only when they are green. `knip` and `pnpm audit` run once a day on `main` (`housekeeping.yml`), so a new advisory or a stale report never turns a pull request red; Knip only reports.

| Command                        | What it does                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                     | Starts the whole project for local work: Docker and the local services, `apps/backend/.env` when missing, the migrations, the Language Pack, then the backend and Metro on the first free ports, with the app pointed at that backend. `PORT` and `SLOVO_METRO_PORT` change the defaults (8787, 8082). |
| `pnpm lint`                    | oxlint, the ADR index check, ESLint in every package, then Prettier.                                                                                                                                                                                                                                   |
| `pnpm typecheck`               | TypeScript in every package.                                                                                                                                                                                                                                                                           |
| `pnpm deps`                    | dependency-cruiser: the package boundaries the ADRs set, import cycles and orphan modules. Rules and their ADRs are in [`.dependency-cruiser.mjs`](.dependency-cruiser.mjs).                                                                                                                           |
| `pnpm knip`                    | Knip: unused files, exports and dependencies, and dependencies used without being listed. A daily report in CI, which does not fail anything. Deliberate exceptions, with reasons, are in [`knip.jsonc`](knip.jsonc).                                                                                  |
| `pnpm test`                    | Vitest in every package, and Jest for the component tests of `packages/ui` and `apps/mobile`. Turborepo caches results and tracks `editions/` as an input. The whole suite: CI runs it; locally run `pnpm test:affected`.                                                                              |
| `pnpm test:affected`           | The tests of the packages changed against `origin/main` and those that depend on them; the local test run before a commit.                                                                                                                                                                             |
| `pnpm adr:index`               | Prints one line per ADR, its `summary:`; `--next` prints the next free number.                                                                                                                                                                                                                         |
| `pnpm app-pass`                | The full Maestro app pass: every screen route with a screenshot (ADR 0226, `scripts/app-pass.mjs`).                                                                                                                                                                                                    |
| `pnpm dev:admin`               | The owner admin's Vite dev server; `--mock` serves it with test data.                                                                                                                                                                                                                                  |
| `pnpm admin`                   | Operator commands of the admin: people, Агент tokens, Owner checks (`pnpm admin check add <version> <text>`).                                                                                                                                                                                          |
| `pnpm cron`                    | One run of the alerts Cron service.                                                                                                                                                                                                                                                                    |
| `pnpm describe:api`            | Regenerates the API description `v1.openapi.json` from the contracts.                                                                                                                                                                                                                                  |
| `pnpm verify`                  | The checks for a change before a pull request: `lint`, `typecheck` and `test` of the packages changed since `origin/main` and the packages that depend on them, then `deps` and Prettier, printing only what fails. CI runs the test parts the change can affect (all of them on `main`).              |
| `pnpm build:pack uk`           | Builds the Language Pack from the backend's content snapshot (`EXPO_PUBLIC_SLOVO_API_URL`, or `--snapshot <file>`) and prints the content report.                                                                                                                                                      |
| `pnpm switches off`            | `pnpm switches off uk game --reason <text>` is the Kill switch: a Rule that turns a feature off in an Edition for everyone (ADR 0089). Refuses an Edition the backend doesn't find, an unknown feature and no reason.                                                                                  |
| `pnpm reports list`            | Prints the Mistake Reports still to check, newest first. `--edition uk` keeps one Edition's, `--since 2026-10-27` those received from that day on (UTC).                                                                                                                                               |
| `pnpm reports resolve`         | `pnpm reports resolve <id>` deletes a Mistake Report once checked, so the list no longer prints it; an id it doesn't keep exits non-zero and says so.                                                                                                                                                  |
| `pnpm collection-links delete` | `pnpm collection-links delete <id>` deletes a Collection Link, so the owner can take down an abusive name; an id it doesn't keep exits non-zero and says so.                                                                                                                                           |
| `pnpm smoke:halves`            | The full Maestro smoke as two halves at once on two simulators, with a pass/fail list per half; see [Run the UA Edition on the simulator](#run-the-ua-edition-on-the-simulator).                                                                                                                       |
| `pnpm source:*`                | `source:words`, `source:idioms`, `source:corrections`, `source:synonyms` draft Entries for review, `source:lemmas` picks candidate Lemmas, `source:hrinchenko` builds the Грінченко index; see [`tools/sourcing/README.md`](tools/sourcing/README.md).                                                 |
| `pnpm content`                 | `pnpm content add\|edit\|retire\|flag <kind> …` write through the content write API with the Агент token; `have`, `counts`, `check <kind> <drafts>`, `verify` and `import` as in [`tools/content/README.md`](tools/content/README.md). See [`tools/content/README.md`](tools/content/README.md).       |
| `pnpm format`                  | Rewrites files with Prettier.                                                                                                                                                                                                                                                                          |

Dependency advisories that have no fix yet are ignored in [`pnpm-workspace.yaml`](pnpm-workspace.yaml) with a review date. Look at that list when you touch dependencies, and drop an entry as soon as a patched release exists.

## License

Proprietary, all rights reserved: see [`LICENSE`](LICENSE). The code is public to read, not to reuse.

## Working in this repo

Agents follow [`CLAUDE.md`](CLAUDE.md); in short:

- Work comes from GitHub issues written as STAR tickets (Situation / Task / Action / Result / Blocked by). The **Result** checklist is the definition of done.
- Issues carry one type label (`feature`, `bug`, `chore`, `docs`), `area:*` labels and a version milestone (`0.1` to `1.0`). `ready-for-agent` marks a ticket that is fully specified, and `spec` marks a spec.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/); CI checks the PR title and every commit of a PR with commitlint ([`commitlint.config.js`](commitlint.config.js)). To check locally, put `pnpm commitlint --edit "$1"` in your own `.git/hooks/commit-msg`. Everything in the repo is written in English.

### `main` takes changes through pull requests

The repo is public, and the ruleset «main: green CI before merge» lets a pull request merge into `main` only when CI is green. Nobody pushes to `main` directly.
