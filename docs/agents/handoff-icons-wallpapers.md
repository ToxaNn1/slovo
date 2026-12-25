# Handoff: app icons and wallpapers (branch feat/icons-wallpapers)

Owner brief: 25.12, points 7.2 + 7.3 (variants А and Б). Heavy mode. Push to feat/icons-wallpapers; no PR. Delete this file in the last commit.

## Done (pushed)

- Icons drawn, `modules/app-icon`, switches (2720e85, 5a98232).
- Icon screen: `src/app/settings/app-icon.tsx`, `AppIconPicker` (ui), `settings/app-icon.ts` hook, `app-icons.ts` (+test), `slovo-app/icons` (metro + `jest.app-icons.cjs`), «Вигляд» row (iOS, module, `appIcons`), app-pass step. Native names `appIcon`, `photos` in `nativeModules`.
- Analytics: `composition.analytics.appIconChosen(id)` → `settingChanged {setting: 'appIcon'}`; `shareCardShared(card, entryId?, format?)` with new property `format` (`ShareCardFormat` in core: story|square|wallpaper).
- Wallpaper picture: `shortenAtBoundary` (core, tested), `wallpaperDrawing` tokens + roles, `WallpaperCard`, `wallpaperMeasure`, `wallpaperMeaning` (ui, exported); strings `share.wallpaper.*`. Not wired yet.

## Next

1. `ShareSheet`: format `'wallpaper'` (segment `share.wallpaper.format`) only for a Word body and when a `wallpaper` prop {screen, onSave(view)→saved|denied|failed, onOpenSettings} is given; preview = `WallpaperCard` at screen × scale; off-screen capture at screen points; button `save`/`saving`; lines saved/denied(+`openSettings` button, `Linking.openSettings`)/failed. Tests in ShareSheet.test.tsx.
2. App: `share-card-sheet.tsx` passes `wallpaper` when `nativeModules.has('photos')`, `wallpapers` on; capture via view-shot at `Dimensions.get('screen')`, `SlovoPhotos.addImage(fileUrl)`; analytics `shareCardShared('entry', id, 'wallpaper')` on saved. `sessionShareFormat` must fall back to story for non-Words.
3. Brief steps: App Group file (own file, not the Widget Snapshot; Words of the Day of the coming days with `wallpaperMeaning`, colours, screen size), App Intent «Шпалери зі словом дня» (see existing `appIntents` in app.config.ts and `edition-strings/app-intents.ts`), steps screen (reuse `WidgetGuideSteps`, row «Шпалери» icon `wallpaper` exists), glossary, Apple docs quote.

## Notes

- RNTL 14: `render`/`fireEvent` are awaited. apps/mobile `*.test.ts` run in vitest, `*.test.tsx` in jest.
- Ukrainian iOS names in `share.wallpaper.saved` are unchecked.
- No Xcode/simulator in the cloud: nothing native compiled, no screen looked at.
