# Assets of the UA Edition

- `icon.png`: the app icon, the design's app mark (a red square, the ink wedge and the S cut in red), written by `generate-icon.mjs` (run it with `node`), with the two layers of the Android adaptive icon, `android-icon-foreground.png` (the ink wedge on transparency, the S cut out of it) and `android-icon-monochrome.png` (the same in white), and `notification-icon.png`, the small Android notification icon (the same in white on 96 pixels). Changing any needs a new development build.
- `app-icons/`: the app icons the reader may choose on iOS, listed in `app-icons.json` (`AppIconsSchema`): each `<id>.png` at 1024 × 1024 and `<id>-preview.png` for the icon screen, drawn by the same `generate-icon.mjs`, the default one also as `icon.png`. A test fails when a listed icon is not drawn.
- `fonts/`: the Edition's own fonts, described in [`fonts/README.md`](fonts/README.md). Unbounded and Onest, its word and UI families, and the Word of the Day font (ADR 0006).
- `sounds/`: the four Interface sounds, `shout`, `right`, `wrong` and `tap` as `.wav` files, written by `generate-interface-sounds.mjs` from the design's oscillator settings (run it with `node`). The app bundles each file the Edition brings and plays it with `expo-audio`, behind the `sounds` Feature Switch and «Звуки».
- `notification.wav`: the sound of notifications, named by `notificationSound` in `edition.json`. The app config checks that it is a `.caf`, `.wav` or `.aiff` file of at most 30 seconds, which are the limits of iOS, and the `expo-notifications` plugin bundles it. Changing it needs a new development build.

The sound is the design's tap, quieter (owner 02.11): `generate-interface-sounds.mjs` writes it beside the Interface sounds, so no third-party licence is involved.

## Illustrations

The Illustrations a Word names in its `illustration` field live in the Media Store, not here (ADR 0099): square PNGs of at most 150 000 bytes, put there once by `import-media` from commit `3c4770c8f` (`docs/deploy.md`). The Narrator Voices' Recordings live there too.

The 15 Illustrations are **placeholders**: simple vector drawings in `illustration-sources/`, one SVG per Illustration, exported to PNG at 512×512 by a headless browser. Each sits on its own light tile, so the one Illustration reads on light and dark cards alike. `illustration-sources/contact-sheet.png` shows all 15 on the light and the dark background. Final art replaces them before 1.0.
