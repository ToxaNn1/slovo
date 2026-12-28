---
summary: Text on the bright accent is `onAccent`, white wherever white reaches 3:1 on it and the Colour Set's ink elsewhere; the grounds stay the accent and no role for filled grounds is added (supersedes 0240's point on text on the accent).
---

# Text on the accent is white

Dark text on the bright accent passed 4.5:1 and still read badly. A first answer took the text off the accent and turned its grounds to ink and cream; the owner took that back: the red grounds are the look of the app, and only the text on them changes.

## Decision

- **The grounds stay the accent**: the primary button, a chosen tile, a label, a right answer, the heroes, «Перевір себе», the top of an Entry's details.
- **Text on the accent is `onAccent`**, and so is an icon or a mark beside it. It is white where white reaches 3:1 on the set's accent, else the set's ink: the dark looks of Вохра, Малахіт and Мальва keep the ink.
- **The giant letter behind a title** is the accent's dark edge where the text is white, for white vanishes on cream; it stays cream under the sets that write in ink.
- **What is not text keeps its colours**: an ink button on the accent with its cream label, rarity and progress bars, the Mascot, cream plates with ink text.
- **The accent as a text colour** is for large text at 3:1 or more; small text takes `accentText` (ADR 0240).
- **The widget and the Collection's web page follow the same rule** through the same role.

The Edition check holds `onAccent` to this rule in every Colour Set.

## Consequences

- White on the accent is 3.05 to 3.96:1, under the 4.5:1 that WCAG AA asks of small text. The owner chose how it reads over the number.
- A new Colour Set gives `onAccent` by the same rule.
