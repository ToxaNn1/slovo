---
summary: The reader may put one of the Edition's photos behind the whole Feed; everything over it draws in the dark look on scrims that keep every text at 4.5:1 over a white pixel, and the scrim opens only over measured empty room.
---

# A Feed Background lies under the whole Feed

The owner wants photos of Ukraine behind the Feed, visible as photos, with every text still readable (31.12).

## Decision

- One still image fills the screen behind the status bar, the header, the cards and the tab bar. It is never drawn per card, and the cards slide over it. It is JavaScript and assets only.
- Everything over it draws in the dark look of the Colour Set in both Themes. An Entry card keeps its room and loses its fill, outline and shadow. Feed Notices and the closed Word of the Day keep their own grounds.
- The scrim is the dark background of the set: 25% over the whole photo and 71% more under text, 78% together. The numbers are the lightest pair near the mock that needs only small changes of the text colours: `onPhotoColors` mixes the ink into a text colour until it reaches 4.5:1 over a white photo, the worst case. A test holds every Colour Set to it.
- The strong scrim lies under the whole page by default. It opens only over the empty room a card measured under its settled text. A long, unmeasured or turned card keeps it whole, so a mistake costs beauty, not reading.
- The Feed's header draws the same photo again at the same place, cut to its height, because a card must pass under it unseen and no plain colour matches a photo.
- `none` is the id of «Без фону». An id the Edition does not have draws no photo and is kept, since another device may have it.

## Consequences

- A photo with its small preview and its author is all a new Feed Background needs.
- The photo is decoded once and drawn twice.
