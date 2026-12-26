# iOS impact of feature/2834-android-release

Scope: `git diff origin/main...origin/feature/2834-android-release`, apps/mobile, packages/ui, packages/contracts (strings, app-config, analytics), editions/uk, app/app.json, .github/workflows/ota-update.yml. Skipped apps/studio*, docs/store, apps/admin and apps/site. Every iOS path was checked against `origin/main`. Read-only: I did not recompute the iOS fingerprint (the checkout has no node_modules), so the ADR 0239 value `1b335cf…` is still unverified here.

Counts: 0 blocker, 1 important, 5 nits.

## Blocker

None found.

## Important

### I1. The new font files change the weight iOS draws for 19 type roles

- Where: `editions/uk/assets/fonts/Unbounded-Bold.ttf`, `Unbounded-Medium.ttf` and `Onest-ExtraBold.ttf` (new, top level). `apps/mobile/app.config.ts:669` embeds every top-level font on iOS (`ios: { fonts: edition.fonts() }`). The roles live in `packages/ui/src/tokens/*.ts`, e.g. `feed.ts:1486` `railChip: role('word', '700', …)`.
- Why iOS changes: `typeStyle` sets `fontFamily: 'Unbounded' | 'Onest'` plus `fontWeight`. iOS (RCTFont) picks the face in the family whose weight is closest. On main the family had no 500 or 700 Unbounded face and no 800 Onest face, so:
  - `word` at 700 (11 roles: eyebrow, voiceLabel, dashboardRarity, railKicker, railChip, railLabel, wordOfTheDayEyebrow, dueQuizProgress, badgeFamilyLabel, levelLabel, profileRecordLabel) drew **Unbounded-SemiBold**. They now draw **Unbounded-Bold**: heavier and wider.
  - `word` at 500 (6 roles: shareForm, reminderTime, aboutDescription, heroDefinition, collectionCount, crosswordSolved) drew **SemiBold**. They now draw **Medium**: lighter.
  - `ui` at 800 (2 roles: streak, hubGroupTitle) drew **Onest-Bold**. They now draw **Onest-ExtraBold**.
- What breaks on iOS: the look the owner approved on iPhone changes in many places at once. Unbounded Bold is wider than SemiBold. Tight one-line spots measured against the old face can now wrap or overflow on an iPhone SE: the correction chip (`CorrectionTypeRow`, which gets no `chipSpace` on iOS), the rail kickers and labels, the Profile and level labels, and the dashboard rarity line. The fonts README says this is deliberate ("neither platform draws a nearest face"), but the branch has no iOS look check for it. All Maestro checks under `android-checks/` run on Android.
- Suggested fix: before 1.0.2, run the iOS look pass for these roles: SE and Pro Max, light and dark, largest text size. Get the owner's yes on the heavier and lighter faces. If the owner wants iOS unchanged, keep the three new files Android-only: put them in `fonts/android/` and leave them out of the `ios.fonts` list.

## Nits

### N1. EditionTabs now re-renders on every navigation, on iOS too

`apps/mobile/src/shell/edition-tabs.tsx:424`: `useBackFollowsTabHistory` calls `useRootNavigationState()` on every platform. The tab navigator's host now re-renders, and re-subscribes a no-op BackHandler, on every push, pop or param change anywhere in the app. On main it did not. With the React Compiler the cost is probably small, but it is work iOS never needs. Fix: read the state inside the press handler (e.g. `navigationRef.getRootState()`), or call the hook only when `Platform.OS === 'android'` through a split component.

### N2. Onboarding shout: the "beside the Mascot" state now latches on iOS too

`packages/ui/src/onboarding/OnboardingStepParts.tsx:155`. Once `reachesMascot` is true, the narrowed layout stays for the life of the step. The hero is computed from `shoutHeight`, which starts at the full line height (the most room for the marks) and then shrinks once measured. A step whose first frame reaches the Mascot and whose settled frame does not will keep the narrowed, smaller shout on iOS, where main settled on the full width. Steps remount per step (`key={step.number}`), so the latch does not leak across steps. Worth one look at every step on SE and Pro Max. The latch could be limited to Android if iOS never oscillated.

### N3. One-line SheetTitle now shrinks in JS on iOS (Mistake Report sheet)

`packages/ui/src/primitives/SheetParts.tsx:51`. Main used native `adjustsFontSizeToFit` with a 0.5 floor; the branch measures the title and sizes it itself. On iOS, lineHeight and letterSpacing now shrink with the font, so the slanted title band gets shorter when «ПОВІДОМИТИ ПРО ПОМИЛКУ» shrinks on an SE. Until the measure lands, the first frame is the full size cut with «…», which the sheet's slide-in probably hides. Cosmetic: confirm on SE.

### N4. When the Daily Crossword can't open, iOS now slides back instead of redirecting

`apps/mobile/src/app/game/crossword.tsx:60`. `<Redirect href="/game">` became `router.dismissTo('/game')` in a focus effect. When the crossword is not `open`, iOS now shows the crossword frame for a moment and plays a pop animation back to the Game hub, where main replaced the screen at once. If `/game` is not in the stack (opened by a link), POP_TO replaces the screen, so nothing breaks. Acceptable; noted because it is an iOS behaviour change.

### N5. The "notifications off" copy now says «телефона» instead of «iOS» on iOS

`editions/uk/strings.json:1304-1305`: «…вимкнено в налаштуваннях телефона…» and «Відкрити налаштування телефона». On main these read «…iOS». The new copy is correct on both platforms but changes iOS UI text. Confirm the owner said yes (БУЛО / СТАЛО).

## Confirmed fine on iOS (intentional or identical)

- **Platform branches in packages/ui.** `tokens/platform-os.ts` resolves to `'ios'` in Metro iOS and in Node, and there is no `.ios` override. On iOS:
  - `tightLineDrop` returns the same values as main, so the always-on transforms in Button, LetterWheel, EntryKicker, GoalReachedCardFoot and TotalXp equal main's iOS-only ones.
  - `hardShadow` / `softShadow` return the same `shadow*` objects: CorrectionTypeRow, CrosswordDayCard, GameHub and Switch are unchanged; `toastElevation` keeps radius 15, offset 10, opacity .4.
  - `tabBar.homeIndicatorOverlap` is still 19.
  - `shrunkFontSize` / `fontPixelsPerPoint` are identity on iOS (TextFit, WholeWordsText, EntryKicker, SheetTitle).
  - The WholeWordsText falling marks and zero-width-space hyphen breaks are Android-only. FallingMarks' Android branch is gated. CorrectionTypeRow's `chipSpace` is `''` on iOS.
  - BottomSheet's `statusBarTranslucent` / `navigationBarTranslucent` are Android-only props; KeyboardAvoidingView stays `padding`.
- **Small layout fixes that apply to iOS too (intentional).** RailScreenHero's kicker `flexShrink` and `key={label}`, MistakeReportSheet's comment label `flexShrink`, and the Questionnaire's `questionLabel` role (lineHeight 15 instead of 12, `questionnaire-screen.tsx:99,117`).
- **app.config.ts.**
  - The `ios.*` block and the plugin order are unchanged. `platforms` was already `['ios','android']` on main.
  - The expo-font 58.0.12 plugin merges `fonts` with `ios.fonts`, so iOS still embeds every top-level font. Files in `fonts/android/` are not listed (`readdirSync` is not recursive).
  - The Android-only additions write only Android resources or settings: `withMeasuredTextView`, `withClockDialogAccent`, the `android` key, expo-notifications `icon` / `color`, and Sentry `experimental_android`.
  - `@bacons/apple-targets` now gets `appleTeamId` (J22TJ2CDTU, the same team): this sets the widget target's team; all of these feed the expected one fingerprint change.
- **expo-navigation-bar 58.0.4** has `"platforms": ["android"]` (no iOS pod), and its `NavigationBar` component returns null on iOS.
- **Root layout and tabs.** The `_layout.tsx` column has `maxWidth: 480` and `supportsTablet: false`, and every iPhone is ≤ 440 pt wide, so iOS layout is unchanged. EditionTabs' Back hook is a no-op on iOS, apart from N1.
- **Notifications.** On iOS the scheduler still uses a CALENDAR trigger with the same fields and makes no channels (`createChannels` resolves at once). The iOS time picker is still the spinner in a sheet, and its presence check is the same view manager `RNDateTimePicker`.
- **Share.** The iOS path is `Share.share({url})` / `({url,title})`, the same as main.
- **Google sign-in.** On iOS it uses `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `configure({ iosClientId })`, as before.
- **Sentry.** On iOS the release is `app.slovo.uk@<CFBundleShortVersionString>+<CFBundleVersion>` with dist = build number, the same name the SDK and Xcode upload used on main. Expo Go gets no explicit release. The new `platform` tag is intentional. PostHog's new `platform` event property is intentional.
- **Widget and Settings.** The FirstWeekCard day 5 text and the Settings "Віджети" row both depend on `nativeModules.has('widget')`, which is true on the iOS store binary, so iOS shows the same text and row as main.
- **ota-update.yml / ota-plan.ts.**
  - An iOS update whose fingerprint differs from the newest finished iOS build on the channel refuses the whole run. A failed fingerprint with an existing build also refuses.
  - A platform with no build (Android today) is skipped with a notice.
  - The republish path checks each platform's update in the group against its newest production build.
  - iOS 1.0.1 keeps getting OTA from main until this branch merges, because main's workflow is unchanged until then. After the merge, until 1.0.2 is built, the run refuses iOS, as ADR 0239 intends.
