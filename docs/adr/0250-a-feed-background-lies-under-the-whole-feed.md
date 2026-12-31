---
summary: The reader may put one of the Edition's photos behind the whole Feed; everything over it draws in the dark look on scrims set by how bright that photo is, which keep every text at 4.5:1 over 99% of its pixels, and the scrim opens only over measured empty room.
---

# A Feed Background lies under the whole Feed

The owner wants photos of Ukraine behind the Feed, visible as photos, with every text still readable (31.12).

## Decision

- One still image fills the screen behind the status bar, the header, the cards and the tab bar. It is never drawn per card, and the cards slide over it. It is JavaScript and assets only.
- Everything over it draws in the dark look of the Colour Set in both Themes. An Entry card loses its fill, outline and shadow, and with them the room under it: its tabs lie at the foot of the page, right over the tab bar, and a toast stands above them (owner, 31.12). While Self-check keeps it closed, its button keeps the card's bottom padding. Feed Notices and the closed Word of the Day keep their own grounds.
- The scrim is the dark background of the set, and follows the photo. It covers 13% where a card is empty. Under text it covers at least 60%, as on the mock, and more until the photo's bright parts are no lighter than a luminance of 0.1: 60% on the darkest photo of the UA Edition, about 70% on the brightest.
- "Bright parts" is `brightest` in the Edition's tokens: the 99th percentile of the photo's WCAG pixel luminance. A test measures the file again. `onPhotoColors` mixes the ink into a text colour until it reaches 4.5:1 there, for every photo and Colour Set. Up to 1% of a photo's pixels may leave a text under 4.5:1: a scrim safe over a pure white pixel hid the dark photos for the sake of a few points (owner, 31.12).
- The Stress mark of a headline is the accent where it holds 3:1 on that ground, else the accent with the least ink that reaches it. A title has no rule under it, and the chosen tab has a thin mark under its name, with no line over the tabs (mock «А», owner 31.12, a look to try). The other accent marks (that mark, an Example's quote mark, the strike through a wrong form) keep the plain accent of the mock, under 3:1: each repeats what a text beside it already says.
- iOS takes the status bar's style from the native screens alone (`UIViewControllerBasedStatusBarAppearance`), and a tab's screen sets none. So a Feed on a photo holds an empty native screen that asks for light text.
- The strong scrim lies under the whole page by default. It opens only over the empty room a card measured under its settled text. A long, unmeasured or turned card keeps it whole, so a mistake costs beauty, not reading.
- The Feed's header draws the same photo again at the same place, cut to its height, because a card must pass under it unseen and no plain colour matches a photo.
- The tab bar is see-through and darker than the page: the scrim of a text twice. The Feed is cut where the bar starts, so no card shows through its labels.
- `none` is the id of «Без фону». An id the Edition does not have draws no photo and is kept, since another device may have it.

## Consequences

- A photo with its small preview, its author and its measured `brightest` is all a new Feed Background needs.
- The photo is drawn twice, behind the cards and behind the header.
