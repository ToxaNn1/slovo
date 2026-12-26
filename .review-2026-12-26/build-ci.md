# Build & CI review: feature/2834-android-release

Scope: `.github/workflows/android.yml`, `.github/workflows/ota-update.yml`, `apps/mobile/app.config.ts` (Android block, Sentry), `apps/mobile/plugins/{clock-dialog-accent,font-family}.ts`, `apps/mobile/modules/share-chooser`, `apps/mobile/eas.json`, `apps/mobile/ota-plan.ts`, `app/app.json`, `scripts/app-pass.mjs`. Line numbers are from the branch checkout. Read against ADR 0239, 0167, 0226 and against `@expo/fingerprint` 0.22.0 / `@sentry/react-native` 8.40.1 in node_modules.

Checked and fine: no secrets in the diff. `android.yml` gets no secrets and only `contents: read`. Every third-party action is pinned to a SHA. Every job has a timeout. No workflow runs `eas build` or `eas submit`. `workflow_dispatch` inputs reach `run:` only through `env:`, and `ota-plan.ts` validates them (rollout is numeric, the address matches a regex, the update group is hex). Sentry upload on Android is gated by `shouldSentryAutoUpload()`, so the release job without a token builds. An update reaches a platform only when that platform's newest finished build on the channel has the same runtime version. In `shell: bash` (`-eo pipefail`), a failed `eas build:list` or `fingerprint:generate` aborts the step instead of skipping the platform. `blockedPermissions` matches the libraries in use (`expo-audio` has background playback and recording off, and nothing uses `requireAuthentication`).

## Blocker

None.

## Important

### 1. [iOS] A runtime-version mismatch on one platform stops OTA for both platforms
- `apps/mobile/ota-plan.ts:201-205`, `.github/workflows/ota-update.yml:178-202` and `:313-323`
- `platformsPlan` refuses the whole run when any platform's newest build has a different runtime version. `@expo/fingerprint` hashes the whole serialized expo config (including the `android` block and plugin props) and every config-plugin module the config loads, whatever the platform (`build/sourcer/Expo.js`, the `expoConfig` and `configPluginModules` sources). So any native change, Android-only ones included (for example an edit to `plugins/clock-dialog-accent.ts`, the `android` block or Sentry's `experimental_android`), moves both runtime versions.
- Failure scenario: the owner makes one Android `beta` build (Play is not live, `onGooglePlay: false`, so Android builds are rare). Later a native change ships as a new iOS `beta` build only. From then on every `publish` to `beta` fails with "The update's android runtime version … does not match": iOS readers get no OTA until someone also makes an Android build. `promote` has the same problem on `production`. The comment at `app.config.ts:209-211` assumes Android-only native code can leave the iOS runtime version alone. That holds only for code inlined there, not for `./plugins` or the config JSON.
- Fix: when a platform's build has another runtime version, skip that platform with a `::warning::` the same way a platform with no build is skipped. This is no less safe: EAS would never deliver that update to that build anyway. Refuse only when no platform matches. Another option is a `platforms` input so the owner can name the target explicitly. Update the `platformsPlan` tests and the ADR 0167 wording to match.

### 2. The cached Android development client ignores AppConfig and theme-token changes
- `.github/workflows/android.yml:79-82` (app cache key) and `:27-34` (push `paths`)
- The native project depends on `app/app.json` (package, domain and intent filters, adaptive icon, notification icon and colour, `appleTeamId`) and on `editions/uk/tokens.json` plus the `@slovo/ui` tokens (`editionAccent` → the colours of `withClockDialogAccent`). Neither is in `hashFiles(...)`, and `app/**` is missing from the push `paths`.
- Failure scenario: a change to `adaptiveIcon`, `notificationIcon` or the accent colour restores the old APK on a cache hit. Maestro then screenshots the old native look and the run goes green. On a spec branch, an `app/app.json`-only push does not even start the workflow. That defeats ADR 0239's "the look happens in CI".
- Fix: add `app/app.json`, `editions/*/edition.json` (the intent filters list every Edition), `editions/uk/tokens.json`, `packages/ui/src/tokens/**` and `apps/mobile/package.json` to the app-cache key, and `app/**` to `on.push.paths`.

## Nit

- `.github/workflows/android.yml:283-286`: the boot-wait loop ends after 360 s without failing, so a stuck emulator surfaces later as confusing `adb install` or Maestro errors. Add `|| { echo "::error::emulator did not boot"; exit 1; }` after the loop.
- `.github/workflows/android.yml:39-41`: `cancel-in-progress` on `android-${{ github.ref }}` means a push to the same spec branch cancels a manually started `pass: full` run (up to 120 min). Put `github.event_name` in the group, or do not cancel dispatch runs.
- `apps/mobile/app.config.ts:404-417` (`ANDROID_SYMBOLS`): the comment promises an R8 mapping upload, but nothing turns on release minification (`expo-build-properties` has only `ios`, and the RN template's `android.enableMinifyInReleaseBuilds` defaults to false). There is no mapping, so `includeProguardMapping` and `autoUploadProguardMapping` do nothing (and the bundle is not shrunk). Either turn on minify on purpose, together with the keep rules, or reword the comment.
- `.github/workflows/ota-update.yml:179-181`, `:183-190`, `:316-318`: `2>/dev/null` on `eas build:list` and `fingerprint:generate` means a failed EAS call ends the step with no message (pipefail). Send stderr to a file and print it on failure.
- `apps/mobile/ota-plan.ts:211-215`: in `promote`, when builds exist but the group has no update for them, the error still says "No platform has a finished build on the channel", which is misleading. Make it "No platform matches".
- `apps/mobile/modules/share-chooser/android/src/main/java/app/slovo/sharechooser/ShareChooserModule.kt:36-38`: `pending = promise` is set before `startActivityForResult`. If that call throws, the promise is rejected by the exception but stays in `pending`, and the next `open` resolves an already-settled promise. Set `pending` after the call succeeds, or clear it in a `try/catch`.
