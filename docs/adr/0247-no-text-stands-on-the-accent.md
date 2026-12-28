---
summary: No text stands on the bright accent in any Colour Set; filled tiles take `fill`, large cards `panel`, each with its own text role, and the accent stays for edges, lines, marks, icons, progress and large numbers (supersedes 0240's point on text on the accent).
---

# No text stands on the accent

Dark text on the bright accent passed 4.5:1 and still tired the eye, and cream text on it failed. The owner compared four looks and picked the fourth: ink and cream carry the text, and the accent only marks.

## Decision

- **A filled tile is `fill` with `onFill`**: the primary button, a chosen tile, a label, a right answer. Light: ink with cream text. Dark: cream with ink text. The 3D edge under it is `fillEdge`, the accent.
- **A large filled card is `panel` with `onPanel`**: a hero, «Перевір себе», the top of an Entry's details. Light: ink. Dark: the Theme's `tile`. A large number or mark on it is `panelAccent`, the accent at 3:1 or more. A button on it is `panelButton` with `onPanelButton`, cream with ink text.
- **The accent is no ground for text.** It draws lines, edges, shadows, progress, icons, marks, the logo and the Mascot. `onAccent` colours only a mark or an icon on it.
- **The accent as a text colour** is for large text at 3:1 or more; small text takes `accentText` (ADR 0240).
- **A right and a wrong answer differ by more than colour**: a mark, a strike or an outline tells them apart.
- **The widget and the Collection's web page follow the same rule** through the same roles; on Пергамент and Синій the widget's fill is that palette's text colour.

The Edition check holds every pair at 4.5:1 in every Colour Set, and that no filled ground equals the accent.

## Consequences

- A new Colour Set gives all eight roles in both Themes.
- The native splash, its overlay and the site keep the red ground: they show the logo.
