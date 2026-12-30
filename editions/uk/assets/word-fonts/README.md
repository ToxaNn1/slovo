# Word Fonts of the UA Edition

The faces of the Word Font choice (`wordFonts` in `tokens.json`) besides the default, which is the Edition's own Unbounded and Onest. Each draws the whole app: its `word` file stands in for Unbounded, its two `ui` files for Onest. The app loads the chosen font's files from JavaScript (`apps/mobile/src/settings/word-font.ts`), so, unlike the fonts in `../fonts`, they are not embedded in the native build and an update can carry them.

| Word Font   | Files                                                               | Made from                                           | Licence               |
| ----------- | ------------------------------------------------------------------- | --------------------------------------------------- | --------------------- |
| Книжний     | `LiterataWord-ExtraBold`, `LiterataText-Regular`, `-SemiBold`       | Literata 800 at `opsz` 36, 400 and 600 at `opsz` 14 | `OFL-Literata.txt`    |
| Каліграфний | `BonaNovaWord-Bold`, `BonaNovaText-Regular`, `-Bold`                | Bona Nova 700, 400 and 700                          | `OFL-BonaNova.txt`    |
| Зошитовий   | `PlaypenSansWord-ExtraBold`, `PlaypenSansText-Regular`, `-SemiBold` | Playpen Sans 800, 400 and 600                       | `OFL-PlaypenSans.txt` |

`scripts/word-fonts.py` makes every file from Google Fonts' static builds; change the script and run it, never a file by hand. It:

- draws the letters at the size of the brand font they stand in for and gives them that font's line box, so the app sets every Word Font at the same sizes and lines;
- keeps Latin, Ukrainian and other Cyrillic letters, punctuation and the Stress mark (U+0301), with `ccmp`, `locl`, `kern`, `mark`, `mkmk` and `tnum`;
- draws lining figures in place of old-style ones, and lifts Literata's Stress mark over the dots of «ї» and «Ї»;
- names each font after its file, which is the `family` in `tokens.json`.

The Edition check (`pnpm content check`, `pnpm build:pack`) refuses a file that is missing, that lacks a letter of the alphabet, a Lemma's punctuation or the Stress mark, or that does not set the Stress mark over every vowel in both cases. Onest, for one, has no place for it on а, о, у, є and і.

All the fonts are under the SIL Open Font License 1.1.
