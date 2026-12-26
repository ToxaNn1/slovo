# Word Fonts of the UA Edition

The faces of the Word Font choice (`wordFonts` in `tokens.json`) besides the default. The app loads the chosen one from JavaScript (`apps/mobile/src/settings/word-font.ts`), so, unlike the fonts in `../fonts`, they are not embedded in the native build and an update can carry them.

| File                     | Made from                                                   |
| ------------------------ | ----------------------------------------------------------- |
| `Literata-ExtraBold.ttf` | Google Fonts' variable Literata at `wght` 800 and `opsz` 36 |
| `Onest-ExtraBold.ttf`    | Google Fonts' variable Onest at `wght` 800                  |

Both are subset with `pyftsubset` to Latin, Latin-1, the Ukrainian and other Cyrillic letters, punctuation and the Stress mark (U+0301), with `kern`, `mark`, `mkmk`, `ccmp` and `locl`, and named after their file, which is the `family` in `tokens.json`. Both are under the SIL Open Font License 1.1: see `OFL-Literata.txt` and `OFL-Onest.txt`.
