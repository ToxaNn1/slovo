# Handoff: app icons and wallpapers (branch feat/icons-wallpapers)

Owner brief: 25.12, points 7.2 + 7.3 (variants А and Б). Heavy mode. Push to feat/icons-wallpapers; no PR. Delete this file in the last commit.

## Done (pushed, last 8c9ed33)

- Icons, icon screen, analytics `appIconChosen`, `shareCardShared(card, entryId?, format?)`.
- Wallpaper picture: `WallpaperCard`, `wallpaperMeaning`, strings `share.wallpaper.*`.
- `ShareSheet` format `'wallpaper'` (`ShareSheetFormat`, prop `wallpaper: ShareSheetWallpaper`, `WallpaperSaveOutcome`), tests (85fba65).
- App: `src/share/device-wallpaper.ts` `useDeviceWallpaper` in `share-card-sheet.tsx` and `entry-actions.tsx`; `src/share/wallpaper.ts` (+test) (2cb82b9).
- Core `composition.dailyWallpaper.days()` (`share/daily-wallpaper.ts`, +test): today's chosen WotD + Reserved morning Words of the next 7 days (0a90bd1).
- App writes the daily wallpaper into the App Group: pre-rendered JPGs `daily-wallpaper-<yyyy-MM-dd>.jpg` + `daily-wallpaper.json` `{days:[{date,picture}]}` (`src/wallpaper/*`, writer mounted in `_layout.tsx`), 3 s after open/return and on a Theme change (8c9ed33). Decision: pictures, not data, so Swift draws nothing (the Mascot is SVG); say so in the report.

## Next

1. Swift: `modules/spotlight/app-intents/DailyWallpaperDay.swift` (Foundation only: decode the json, today's picture by local date `yyyy-MM-dd`, else nil) + test target in `apps/widget-tests/Package.swift` via symlink; `DailyWallpaperIntent` in `SlovoAppIntents.swift`: `openAppWhenRun = false`, returns `.result(value: IntentFile(fileURL:…))`, no picture → error with a Localizable text. Info.plist `SlovoAppGroup: appGroup` in `app.config.ts` (infoPlist). Copy the new Swift file in `plugins/app-intents.ts` `writeAppIntents`.
2. Strings (contracts + `editions/uk/strings.json`): intent title «Шпалери зі словом дня», no-Word error, settings row «Шпалери» (subtitle «Нове слово щоранку»), screen intro, 4 steps, button «Відкрити «Команди»» (`shortcuts://`); add keys to `locales` Localizable via `appIntentTitles` or a sibling.
3. Screen `src/app/settings/wallpaper.tsx` reusing `WidgetGuideSteps` (see `settings/widgets.tsx`); «Вигляд» row (icon `wallpaper`) behind `dailyWallpaper`, iOS only.
4. CONTEXT.md: Share Card gets the wallpaper; new term «Daily Wallpaper File». Apple docs quote (IntentFile / set-wallpaper action, runs without asking) for the report. Handbook page named in the report.
5. Lint, typecheck, `pnpm test:affected`; delete this file in the last commit.

## Notes

- RNTL 14: `render`/`fireEvent` are awaited. apps/mobile `*.test.ts` run in vitest, `*.test.tsx` in jest.
- Ukrainian iOS names in `share.wallpaper.saved` and the steps are unchecked.
- No Xcode/simulator in the cloud: nothing native compiled, no screen looked at.
- Owner questions: a saved wallpaper counts as «shared» in Community Counters; without notifications the Core knows only today's Word, so the morning automation fails until the app is opened that day.
