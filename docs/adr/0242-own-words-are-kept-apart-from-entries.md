---
summary: Accepted 26.12.2026. An Own Word is one synced user-state record `ownWords.<own-id>` with its Knowledge Mark in `ownWordKnowledge.<own-id>`, never an Entry and never in `knowledge.*`, so app 1.0.1 and the backend carry both without reading them.
---

# Own Words are kept apart from Entries

**Why.** The owner chose on 25.12.2026 that readers write down words of their own. Such a word has a text, a meaning and a part of speech, and none of what an Entry must have (rarity, Stress, forms, sources).

## Decision

- An Own Word is a `kind: 'ownWord'` of its own, not an Entry with gaps. Its id starts with `own-`, as no Entry id does, and holds no `.`.
- One record per word, `ownWords.<id>`, last write wins. The text is at most 60 characters and the meaning 300, far inside a Sync record's 8 KB.
- Its Knowledge Mark is `ownWordKnowledge.<id>`. Under `knowledge.<id>` app 1.0.1 neither crashes nor loses anything, but it counts the unknown id in «на повторення», a number its reader could never bring down.
- In a Collection it is a `collectionEntries` record like any other: 1.0.1 leaves an id it doesn't know out and keeps its record.
- `Collections.entries` holds Entries alone, so a Collection Link and the Spotlight Snapshot never see an Own Word; the reader's own screens read `items`.
- Its text goes to the reader's own Sync and Data export alone. Search finds Own Words itself, so a query for one is no miss and is not sent to the backend.
