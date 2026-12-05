---
summary: `packages/studio-scenes` owns the one video look of SLOVO in its `edition` module, read straight from `editions/uk` (tokens, decor, fonts), and `apps/video` draws with it; amends 0219.

---

# studio-scenes reads the Edition's look

Status: accepted (owner, 2026-12-04, #2429). Amends ADR 0219.

The Studio's videos and the landing's (`apps/video`) each kept a copy of the look: Рупор, the palette, the fonts, the sounds, the safe zone, text measuring and easing.

- `packages/studio-scenes/src/edition/` is the one module of the video look: the Theme colours (`THEMES`, `PALETTES`, `RED`), Рупор (`Rupor`, `ruporShapes`), the faces (`FAMILIES`, `FONT_FILES`, `Fonts`), the sound set (`SFX`, `SOUNDS`), the safe zone of each size (`layout`), text widths (`textWidth`) and the easings.
- It reads the UA Edition directly: `tokens.json`, `decor/decor.json` and `assets/fonts/*.ttf`; no copy lives in the package. `.dependency-cruiser.mjs` allows this module alone, and only those files.
- `apps/video` takes the look from `@slovo/studio-scenes`; the Studio still imports only the contracts and studio-scenes (0219).
- A free-style video keeps the same safe zone as every other video.
