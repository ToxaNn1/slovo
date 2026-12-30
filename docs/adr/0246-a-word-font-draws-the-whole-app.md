---
summary: The chosen Word Font draws every text of the app, with one face for the `word` family and one for the `ui` family; the widget, the app icon, the splash, the Share Cards and the wallpapers keep the Edition's own fonts; size and line box are baked into the files, and the Edition check refuses a font that does not set the Stress mark over every vowel (supersedes the Word Font part of 0240).
---

# A Word Font draws the whole app

ADR 0240 let a Word Font change the headword alone. A reader who picked one saw it in few places, beside headings in the Edition's font, and the choice looked broken. Now it is the font of the app.

## Decision

- **A Word Font has two faces**, `word` and `ui`, one for each of the Edition's families, and every text is drawn in one of them. Each face lists a file per weight; a type role takes the file nearest to its weight. The first Word Font is the default: it has no faces and is `fontFamilies` as it is.
- **What carries the brand keeps the Edition's fonts**: the widget and its pictures in the app, the app icon, the splash, the Share Cards and the wallpapers.
- **The names stay**: the term Word Font, `settings.wordFont` and the Feature Switch `wordFonts`. The kept choices and the synced data need no migration, and an id that is gone (`plain`) draws the default.
- **The size is baked into the files.** `scripts/word-fonts.py` draws each font's letters at the size of the brand font it stands in for, with that font's line box. The app's sizes, line heights and optical corrections then hold for every Word Font, and `tokens.json` gives only the tracking scale.
- **The app doesn't change fonts before the reader's eyes.** All files of the font load together; at launch the splash stays until they do, for a second at most, and a later choice keeps the font on screen until the new one is ready. A failure draws the default.
- **The Edition check covers the place of the Stress mark**, for every font that sets a Lemma: both faces of a Word Font, the word family and the Word of the Day font. Each vowel, in both cases, needs an anchor that puts the middle of the mark between the letter's own edges. A glyph for the mark is not enough: Onest has one, yet sets it beside а, о, у, є and і.

## Considered options

- **A size scale per font in `tokens.json`**, as in 0240: rejected; every size, line height and correction in the app would have to apply it.
- **A new name for the term and the setting**: rejected; it would migrate the readers' kept choice for no gain to them.

## Consequences

- A new Word Font needs a file for both faces and a line in the script, and must pass the check.
- The check reads TrueType outlines only; a font with others is refused.
- The Word Font files are larger than before, and still only in the JavaScript bundle (ADR 0240).
