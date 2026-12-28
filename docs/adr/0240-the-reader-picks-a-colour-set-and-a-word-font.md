---
summary: The reader may draw the app in one of the Edition's Colour Sets, each a full light and dark palette in `tokens.json`, and in one of its Word Fonts (what a Word Font draws, its files and its check: superseded by ADR 0246); the first of each is the default and the Edition's own look, the choice syncs by id like the Theme, and both sit behind the Feature Switches `colorSets` and `wordFonts` (extends 0006; its point on text on the accent: superseded by ADR 0248).
---

# The reader picks a Colour Set and a Word Font

An Edition had one palette and one headword font, and only the Theme changed the look. Now the reader picks both on Settings › «Кольори».

## Decision

- **A Colour Set is a full palette**, every colour role in a light and a dark look, listed in `colorSets` of the Edition's `tokens.json`. The Theme stays a separate choice.
- _Superseded by ADR 0246: a Word Font draws the whole app._ **A Word Font changes the headword alone**, where it is the display title. It carries its family, weight, size and tracking scale in `wordFonts`. A Correction's two forms keep the Edition's font.
- **The first of each list is the default** and must equal the Edition's own `colors` and `word` family; the schema refuses anything else. So an Edition without the lists, and a reader who never chose, see no change.
- **Every Colour Set keeps its contrast**, held by the Edition check: the accent, drawn as large text, fills and marks, at 3:1 or more on every ground in both Themes, and small text and small icons, drawn in `accentText`, at 4.5:1. The accent can't reach 4.5:1 itself in the light look, since the dark marks on it would fall below 4.5:1. No text stands on the accent any more: ADR 0248 supersedes this point there. One exception: the default Кіновар keeps the brand red that the native splash, the widget and the site share, so its large marks on the light sunken ground stay at 2.85:1.
- **The choice is an id** in `settings.colorSet` and `settings.wordFont`, last write wins like the Theme (ADR 0041). An id the Edition no longer has draws the default and is not rewritten.
- **The extra fonts are subsets in the JavaScript bundle**, loaded when chosen (how the app waits for them: ADR 0246). An over-the-air update can carry them; the native build embeds only the default font. The Edition check refuses a font that lacks a letter the Edition needs.

## Considered options

- **Fonts embedded in the native build**: rejected; the feature ships in JavaScript only, and each new font would need a store release.

## Consequences

- A new colour role must be given in every Colour Set.
- The widget and the app icon keep the Edition's own colours.
