# Review of spec #2834 (Android release): SUMMARY

Branch `feature/2834-android-release` at `69605a83d`, against `origin/main` (168 commits, 234 files). Read-only review, 26.12.2026. Studio code skipped.

| Area            | Report             | Blocker | Important | Nit    |
| --------------- | ------------------ | ------- | --------- | ------ |
| Core            | `core.md`          | 0       | 0         | 2      |
| Mobile + UI     | `mobile-ui.md`     | 0       | 3         | 6      |
| Backend + entry | `backend-entry.md` | 0       | 2         | 3      |
| Build + CI      | `build-ci.md`      | 0       | 2         | 6      |
| iOS impact      | `ios-impact.md`    | 0       | 1         | 5      |
| **Total**       |                    | **0**   | **8**     | **22** |

## Blockers

None. Nothing found breaks the build, leaks a secret or ships a wrong binary, and the Android workflow on the tip is green (emulator build, release bundle with no secrets, Maestro on small and large phones in both Themes). The repo's main CI (lint, typecheck, tests) has not run on `69605a83d` itself; it runs when the batch PR is opened.

## Important, in suggested order of fixing before main

1. **Railway drops `ANDROID_CERT_FINGERPRINTS`** (`backend-entry.md` #1, `.railway/railway.ts:39-47`): the IaC lists no `preserve()` for it, so a deploy from main loses the value, `assetlinks.json` returns 404 and Collection Links open in the browser instead of the app. Fix: add `ANDROID_CERT_FINGERPRINTS: preserve()`. Verified.
2. **[iOS] The new font files change iOS type** (`ios-impact.md` I1): `Unbounded-Medium`, `Unbounded-Bold` and `Onest-ExtraBold` are embedded on both platforms (`edition.fonts()` takes every file), so 19 type roles draw a different face on iOS 1.0.2 than in 1.0.1 (word 700 bolder, word 500 thinner, ui 800 bolder). Either the owner looks at it on SE and Pro Max in both Themes and says yes, or the three files are kept to Android. Verified that main has none of the three files.
3. **[iOS] The Analytics platform filter misses iOS 1.0.1** (`backend-entry.md` #2): events without `platform` fall back to `$os`, which the PostHog React Native SDK does not send (it sends `$os_name`), so iOS 1.0.1 readers count as no platform. Fix: fall back to `$os_name` too; one PostHog query confirms first.
4. **Back order: onboarding Back can leave the app** (`mobile-ui.md` #1, `apps/mobile/src/shell/edition-tabs.tsx:423-438`): the tabs re-subscribe on every navigation state change and so come before the onboarding's handler (mounted as an overlay, not a Modal); a navigation change under the onboarding on step 2+ makes Back exit. Verified.
5. **[iOS] One platform's runtime mismatch stops OTA for both** (`build-ci.md` #1, `apps/mobile/ota-plan.ts:201-205`): by design in ADR 0167 as amended, but an Android-only native change without a fresh Android build on the channel blocks an iOS hotfix. Suggest: skip the mismatching platform with a notice instead of refusing the run, or an explicit `platform` input.
6. **Android data export may arrive empty** (`mobile-ui.md` #2): the file is deleted when the chooser closes, possibly before Gmail or Drive read it. Check on a real phone; fix by deleting on the next launch instead.
7. **The 480 column is half applied** (`mobile-ui.md` #3): heroes, the result panel, the undo toast and the screen entrance still use the window width, so on tablets and foldables they overflow the column.
8. **Stale Android dev client cache** (`build-ci.md` #2, `.github/workflows/android.yml:79-82`): the cache key ignores `app/app.json` and the accent tokens, and the push `paths` omit `app/**`, so a changed icon or accent passes CI on an old APK.

## iOS 1.0.2 in short

Confirmed unchanged on iOS: `ios.*` config and plugin order, Apple-only plugins, notifications, the time picker, share, Google sign-in, the Sentry release name `app.slovo.uk@ver+build`, and every Platform branch in `packages/ui` except those listed. Changes the owner should see once on an iPhone: the fonts (above), the one-line sheet title now fitted in JS, the Daily Crossword's slide back to `/game`, and the copy «налаштування телефона» in place of «налаштування iOS» (`ios-impact.md` N1-N5). The iOS fingerprint (`1b335cf…`, ADR 0239) was not recomputed in this session.
