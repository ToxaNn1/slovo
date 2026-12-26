# Review: Android release branch: apps/mobile src + packages/ui

Scope: `git diff origin/main...origin/feature/2834-android-release -- apps/mobile packages/ui`, without app.config*, eas.*, ota-plan*, plugins/ and modules/. Checked against docs/react-native.md and ADR 0239. Areas: Android Back (device-back, edition-tabs, onboarding, GameRound, sheets, time picker), the phone column and small or large layouts, platform tokens (hardShadow/softShadow/tightLineDrop), TextFit/WholeWordsText/FallingMarks, share, notification scheduler, Google sign-in, Sentry and PostHog platform tags. Line numbers refer to the branch checkout.

No blockers.

## Important

### 1. The order of Android Back handlers depends on when each one last subscribed. Onboarding Back can exit the app.
- `apps/mobile/src/shell/edition-tabs.tsx:423-438` (`useBackFollowsTabHistory`, deps `[root, gameOn]`) and `apps/mobile/src/onboarding/onboarding.tsx:73-79`.
- BackHandler calls the newest listener first. The onboarding handler subscribes again only when the step number changes. The tabs handler subscribes again on **every** change to the root navigation state and on every change to `gameOn`.
- Failure scenario: the onboarding is open on step ≥ 2. Then the navigation state changes under it. Examples: the remote switches arrive late on a first launch and a tab is added or removed (the Game or Mix switch), or a link or notification tap routes. The tabs handler is now newest. The Feed is the focused tab root with a history of 1, so the press calls `deviceBack.leave()`. The app exits instead of going back one onboarding step, and the onboarding handler never runs.
- Fix: don't rely on subscription order. Use one Back dispatcher with explicit priority (sheet > onboarding > Round > tabs). Simpler option: the tabs handler returns `false` while the onboarding is open (read `onboarding.state.status`), and the onboarding handler takes Back on step 1 too, as a pass-through.

### 2. Android data export: the file is deleted as soon as the chooser "closes", which can be before the receiving app has read it.
- `apps/mobile/src/share/share-sheet.ts:58-61` resolves `'shared'` once `chooser.open` settles. `apps/mobile/src/share/share-file.ts:27-29` then deletes the cache file in `finally`.
- The chooser is started with `startActivityForResult`. Many share targets start in their own task: Gmail compose, Telegram, Drive upload. For those, Android returns the result (RESULT_CANCELED) right away, while the target is still opening. Some targets also read `EXTRA_STREAM` lazily, on send or in a background upload.
- Failure scenario: Settings → data export → choose Gmail or Drive. The JSON is deleted while the target opens. The attachment ends up missing or empty, or the upload fails. The share-card path keeps its file, so only the data export (ADR 0135) is hit.
- Fix: on Android, don't delete right after the chooser returns. Options: delete the previous export at the next export or app start, or sweep the export cache on launch, or delete after a delay. Check this on a real phone with Gmail and Drive. The Kotlin module itself is the other reviewer's area.

### 3. The phone column (480) is only half applied. Window-width drawings overflow it on large Android screens.
- `apps/mobile/src/app/_layout.tsx:85-87,127` caps the app at `phoneColumnWidth`. Several components still size their art from `useWindowDimensions().width`:
  - `packages/ui/src/dashboard/RailScreenHero.tsx:80` (`HalftoneGround width={width}`)
  - `packages/ui/src/dashboard/QuietScreenHero.tsx:37`
  - `packages/ui/src/game/ResultPanel.tsx:48` (the slanted ground's points: `x * width`)
  - `packages/ui/src/primitives/UndoToast.tsx:357,485`
  - `packages/ui/src/primitives/ScreenEnter.tsx:63,121-123`
- Failure scenario: a tablet or an unfolded foldable, about 840 dp wide. On Android 16, a screen with smallest width ≥ 600 dp ignores the `portrait` lock, so this also covers any large screen in landscape. The halftone or wedge polygons are computed for 840 pt inside a 480 pt column. The slanted cut lands in the wrong place, and the art spills past the column or is cut off. The undo toast's entry offset and the screen-enter cover are sized for the window, not the column. Phones are not affected: the widest iPhone is 440 pt, and almost every Android phone is ≤ 480 dp.
- Fix: put the column width in context. A `useColumnWidth()` hook = `min(window.width, phoneColumnWidth)`, or the column's `onLayout`. Use it wherever these components read the window width now. Or, until then, keep the app off large screens in the Play listing and manifest.

## Nits

- `apps/mobile/src/shell/edition-tabs.tsx:376-384`: the new constants were placed between `EditionTabs`' JSDoc ("The tabs the Edition shows in effect…") and the function. That doc now sits orphaned above `tabRoots`, and `EditionTabs` (line 441) has none. Move the block above the doc.
- `apps/mobile/src/shell/edition-tabs.tsx:406,429`: `state.index ?? 0` treats a partial state (no `index`) as focused on its first route. React Navigation focuses the **last** route of a partial state. Today the `routeNames` check hides this, but `routes.at(-1)` is the correct fallback.
- `packages/ui/src/primitives/FallingMarks.tsx:51-65`: the Android branch drops `markStyle`. A mark after an empty part (a mark at the start of the text, or two marks in a row) comes out as a bare string with no style, while iOS styles it. No current caller hits this (the Android callers pass the same style for both), but the function's contract is broken.
- `packages/ui/src/primitives/WholeWordsText.tsx:247-258,326`: on Android the line-count copy measures `broken` (with ZWSP after hyphens), while the drawn text uses plain `text` whenever `highlight`, `stressed` or `falling` is set. If `hyphenBreaks` is ever combined with one of those, the measured and drawn lines differ, and a word can break mid-word or be cut. Today only CategoryTile uses `hyphenBreaks`, and with none of them. Use `broken` in every drawn branch, or forbid the combination in the props type.
- `apps/mobile/src/share/share-sheet.ts:60` + `share-card-sheet.tsx:53`: on Android a cancelled chooser counts as a share, so `shareCardShared` analytics are inflated there. This is documented, but PostHog numbers for Android shares should be read as "chooser opened". Consider an Android-only event name or a property.
- `apps/mobile/src/notifications/notification-scheduler.ts:148-151`: Android uses an absolute `DATE` trigger built in the device's zone when the plan is made. After a time-zone change, notifications fire at the old wall-clock time until the next replan. iOS's calendar trigger follows the zone. Replan on a time-zone change, or note the limit in the doc comment.

## Could change iOS behaviour or look [iOS]
- [iOS] `packages/ui/src/mistake-reports/MistakeReportSheet.tsx:124` / `SheetParts.tsx:51-96`: the one-line title is now sized by JS measurement on iOS too, not by `adjustsFontSizeToFit`. «ПОВІДОМИТИ ПРО ПОМИЛКУ» may come out at a slightly different size on iPhone SE. Look at it on SE and Pro Max.
- [iOS] `apps/mobile/src/settings/settings-list-groups.tsx:152-166`, `app/settings/widgets.tsx:48`, `app/feed.tsx:395-401`: the Widgets row, the widgets screen and the day-5 First Week text now depend on `nativeModules.has('widget')`. On an iOS binary without `ExtensionStorage` (an older dev client), the row disappears and day 5 shows the no-widget text. Store builds are unchanged.
- [iOS] `apps/mobile/src/app/_layout.tsx:85-87`: two wrapper Views with `colors.background` now sit around every screen. iPhones are narrower than 480, so there is no visual change, but every layout now sits one level deeper.
- [iOS] Checked and identical on iOS: `hardShadow` (CorrectionTypeRow, CrosswordDayCard, GameHub, Switch), `toastElevation` (radius 15, offset 10, opacity 0.4), `tightLineDrop` without the old `Platform.OS === 'ios'` guards (Button, EntryKicker, GoalReachedCardFoot, LetterWheel, TotalXp), KeyboardAvoidingView `padding` (already the iOS value), `homeIndicatorOverlap` 19, Sentry release `app.slovo.uk@version+build` with dist = build (same as the SDK default). New on iOS: every PostHog event carries a `platform` property, and every Sentry event a `platform` tag.
