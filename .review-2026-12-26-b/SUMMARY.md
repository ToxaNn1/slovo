# Second review of spec #2834 (Android release): SUMMARY

Range `origin/main...d516c201c` (`feature/2834-android-release`, 246 files, +7496/-719). Read-only review, 26.12.2026, `/code-review` at level high over the whole range, then each finding checked by hand in the code. Studio skipped. The deepest look went to the work since `69605a83d`: the fixes of the first review (`7c37b19`, `01058c1`, `da3c550`, `bdb443e`, `8451b40`, `22577d2`), the main merge `9bba46a` with its `BottomSheet.tsx` conflict, and the font revert (`3957112`, `832ba84`, `d516c20`).

| Area                            | Blocker | Important | Nit   |
| ------------------------------- | ------- | --------- | ----- |
| Core                            | 0       | 0         | 0     |
| apps/mobile + packages/ui       | 0       | 0         | 1     |
| Native (Kotlin, config plugins) | 0       | 0         | 1     |
| Backend, contracts, admin       | 0       | 0         | 1     |
| Site                            | 0       | 0         | 0     |
| Workflows and OTA               | 0       | 0         | 0     |
| iOS regressions                 | 0       | 0         | 0     |
| **Total**                       | **0**   | **0**     | **3** |

## Blockers

None.

## Important

None after verification. The review flagged four findings as important. I downgraded three to nits, because their failure needs a narrow window or a rare device. I dropped the fourth because ticket #2842 decided that behaviour.

## Nits

1. **A Round can take Android's Back from another tab during its entrance.** `packages/ui/src/game/GameRound.tsx:140`. PLAUSIBLE.
   - Mechanism: `GameRound` subscribes to Back once, on mount, through `deviceBack.onPress` (`apps/mobile/src/app/game/index.tsx:133`). It lets go only when the Game tab's `Activity` hides, which happens after the next tab's entrance has rested (`edition-tabs.tsx:336-344`). When the focused tab has a pushed screen, `useBackFollowsTabHistory` returns false (`edition-tabs.tsx:438`), so the older Round's taker gets the press before React Navigation's handler does.
   - Scenario: a Round is on, and a link or a notification opens an Entry in Saved. The reader presses Back within the entrance (about 300 ms). «Вийти з гри?» opens on the hidden Game, and the Entry is not popped.
   - Why only a nit: the tab bar is hidden during a Game (`edition-tabs.tsx:518`), so this path needs a link and a fast press.
   - Fix: in `askOnBack`, return false unless the Game screen is focused (`useIsFocused`).
2. **A Share can stay busy as long as the receiving app's screen lives.** `apps/mobile/modules/share-chooser/android/src/main/java/app/slovo/sharechooser/ShareChooserModule.kt:39-48`. PLAUSIBLE: needs a check on a device.
   - Mechanism: Android's chooser starts its target with `FLAG_ACTIVITY_FORWARD_RESULT`, so `OnActivityResult` comes when the target activity finishes, not when the chooser closes.
   - Scenario: the target, for example Gmail compose, opens in SLOVO's task. «Поділитися» in `ShareSheet` stays busy until that screen closes. The next share resolves the old promise (`pending?.resolve(null)`), so nothing leaks. I found no path back into SLOVO while the target stays on top of its task, so the reader should never see a stuck sheet.
   - Fix, if a device shows it: settle on the host's next `onResume` after the chooser has opened.
3. **Pre-1.0.2 iPad events fall out of the iOS filter.** `apps/backend/src/analytics/posthog-client.ts:48`. CONFIRMED in code, low impact.
   - Mechanism: `expo-device` is not installed, so `posthog-react-native` 4.87.3 sets `$os_name` from `Platform.constants.systemName`. That value is `iPadOS` on an iPad running the app.
   - Why low impact: the app is iPhone-only (`supportsTablet: false`) and runs on an iPad only in compatibility mode. Such an event lowercases to `ipados`: it is in neither `ios` nor `android`, and the reader row shows «—».
   - Fix: map `$os_name` values that start with `ip` to `ios`, in `OF_PLATFORM` and `READER_KEY`.

## Dropped after reading the ticket

- **On Android, a cancelled chooser counts as a sent Share Card** (`apps/mobile/src/share/share-sheet.ts:44-60`). Ticket #2842 says so: «the adapter answers `shared` once the chooser opened; the report notes what it does to the share statistics». This is an owner decision, not a bug. When the admin compares the share numbers of the two platforms, read Android's as «chooser opened».
- **The new font faces on iOS** (`Unbounded-Medium`, `Unbounded-Bold`, `Onest-ExtraBold` at the root of `editions/uk/assets/fonts/`). Decided in #2857. At the tip, iOS takes the root files and Android takes the copies with stress anchors from `android/` (`apps/mobile/app.config.ts:278-281`). The root `Onest-ExtraBold.ttf` is the plain font (96 488 B; the copy in `android/` is 96 580 B).

## The first review's important findings (`.review-2026-12-26/`), checked again at `d516c201c`

| #   | Finding                                       | Status                                                                                                                                                                                                                                                                        |
| --- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Railway drops `ANDROID_CERT_FINGERPRINTS`     | **Closed.** `ANDROID_CERT_FINGERPRINTS: preserve()` is at `.railway/railway.ts:48`.                                                                                                                                                                                           |
| 2   | New font faces change iOS type                | **Closed by the owner** (#2857). `3957112` and `832ba84` restore every face on iOS.                                                                                                                                                                                           |
| 3   | The platform filter misses iOS 1.0.1          | **Closed.** The fallback reads `$os_name` before `$os` (`posthog-client.ts:48`). The iPad edge remains, nit 3 above.                                                                                                                                                          |
| 4   | Onboarding Back can leave the app             | **Closed.** The tabs' taker returns false while the onboarding is not finished (`edition-tabs.tsx:430-434`).                                                                                                                                                                  |
| 5   | One platform's mismatch stops OTA for both    | **Mitigated as suggested.** A `platform` input (all, ios or android) has been added to `ota-update.yml:55`, `ota-plan.ts` and the match loop (`ota-update.yml:194`). With `all`, a mismatch still refuses the run, as ADR 0167 has it: run with `ios` for an iOS-only hotfix. |
| 6   | The Android data export may arrive empty      | **Closed.** On Android the export lies in `cache/shared-files` until the next launch, which empties it (`sweepSharedFiles`, `device-share.ts`; `deleteShared: 'atNextLaunch'`).                                                                                               |
| 7   | The 480 column is half applied                | **Closed** by `8451b40`: heroes, the result panel, the undo toast and the screen entrance read `useColumnWidth`. Not checked on a screen.                                                                                                                                     |
| 8   | Stale cache of the Android development client | **Closed.** The cache key hashes `app/app.json` and more (`android.yml:83`), and `app/**` is in the push paths (`android.yml:31`).                                                                                                                                            |

I did not check the first review's 22 nits again.

## The newest code, checked

- **Merge `9bba46a`, conflict in `packages/ui/src/primitives/BottomSheet.tsx`:** resolved correctly. Both sides are kept: main's `lastShown`, the `leaving` style and `onRequestClose` gated on `shown`; and the branch's `statusBarTranslucent`/`navigationBarTranslucent` on both Modals and `behavior="padding"` on every platform. iOS behaviour is unchanged, because iOS already used `padding`. The `leaving` Modal with `onDismiss` stays iOS-only by `use-bottom-sheet-slide.ts:96`.
- **Change to `ShareChooserModule.kt` in `01058c1`:** the module now keeps `pending` only after `startActivityForResult`, so a throw no longer leaves a rejected promise for the next share to resolve. Correct.
- **iOS fingerprint (ADR 0239: `cf7c0ee…`): not verified.** A local `@expo/fingerprint` gives `9ecec6e…` for iOS at `d516c201c`. The hash depends on the EAS environment variables the app config reads (`EAS_BUILD_PROFILE`, the API URL, the Google client ID; `app.config.ts:386-467`), and this session does not have them. The difference proves nothing. Before the 1.0.2 build, compare the value in the ADR with `eas fingerprint:generate --platform ios --environment production`.

## Not done

- No device or simulator pass, and no CI run in this session.
- I read the site, Core and admin diffs only through `/code-review`, which found nothing there.
