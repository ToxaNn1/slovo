# Handoff: app icons and wallpapers (branch feat/icons-wallpapers)

Owner brief: 25.12, points 7.2 + 7.3 (variants А and Б). Heavy mode. Base: origin/feat/save-to-photos. Push to feat/icons-wallpapers; no PR.

## Done (pushed)

- 2720e85: `generate-icon.mjs` draws 9 icons (dependency-free rasterizer) into `editions/uk/assets/app-icons/<id>.png` (1024) and `<id>-preview.png` (276); `app-icons.json` + `AppIconsSchema` (contracts); `app.json` `appIcons`; `appIconDrawing` tokens (`packages/ui/src/tokens/settings.ts`); `plugins/app-icons.ts` + test (a missing icon fails).
- 5a98232: `modules/app-icon` (Swift `SlovoAppIcon`: `current()`, `choose(name|null)`, names `AppIcon-<id>`, default = null); prebuild writes alternate appiconsets and build settings (`withAlternateIcons` in app.config.ts, tested); switches `appIcons`, `wallpapers`, `dailyWallpaper` (depends on wallpapers) in catalogue, openapi, editions/uk.

## Next

1. Step 2 rest: `nativeModules` entry `appIcon` (`requireOptionalNativeModule('SlovoAppIcon')`); a hook in `apps/mobile/src/settings/`; a `slovo-app/icons` generated module in metro.config.cjs (+ jest map + d.ts) with preview requires; the screen (3 columns, ring) in `@slovo/ui`; Settings «Вигляд» row (iOS only, behind `appIcons`); strings `appIcons.names.*`, title, note «Після вибору iPhone сам покаже коротке повідомлення про зміну іконки.»; route in app-pass.yaml.
2. Analytics: no new events yet. Option: `settingChanged` (`setting: 'appIcon'`, value id) and, for a saved wallpaper, a new event or `shareCardShared` — decide, then implement.
3. Steps 3–8 from the brief: wallpaper format in `ShareSheet` (tokens `ShareCardFormat`), saving through SlovoPhotos, App Group file, App Intent, steps screen, glossary.

## Notes

- Commit email is the noreply from `.github/owner-email` (env sets it); the global rule names the gmail; the project rule wins.
- No Xcode/simulator in the cloud: nothing native compiled.
