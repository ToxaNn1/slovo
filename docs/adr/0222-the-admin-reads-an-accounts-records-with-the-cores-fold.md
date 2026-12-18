---
summary: The owner admin may import one Core entry, `@slovo/core/progress-derivations` — pure functions and declarations with no port or state: `levelOf`, `deriveStreak`, the fold of the XP log (`foldXpLog`, `xpLogOfSynced`, `activeDaysOf`), the record readers (`readRecords`, `readRecord`) and the record declarations of the saved Entries, the Mix, the Knowledge and the progress — so the Account page shows Level, Streak and records as the app derives them and keeps only the wording; every other Core module stays out of the admin (amends 0088).
---

# The admin reads an Account's records with the Core's derivations and fold

Decisions of 2026-11-29 (ticket #2236) and 2026-12-04 (ticket #2435), by the owner. ADR 0218 (Level and Streak) is merged into this ADR.

ADR 0088 lets the owner admin import the contracts alone. The Account page (ADR 0213) shows an Account's Level, Streak, Best Streak, Streak freezes left and its synced records. Level and Streak are never stored (ADR 0066): the app derives them from the XP log. Written again in the admin, the curve of the Levels, the freeze rules and the fold of the XP log drifted from the app's (the first copy of the fold had its own key prefixes, record shapes and Active Day rules), and the owner read numbers the reader never sees.

## Decision

- The Core has one more entry point, `@slovo/core/progress-derivations`: pure functions of their arguments, with no port, store or state. It exports `levelOf` and `deriveStreak`; the fold of the XP log `foldXpLog(records, rules)` (the latest reset marker, the Daily Goal in force, the Review and Seen-Word caps, Active Days, freezes, Breaks and the milestones; `openXpLog` folds with it, the Edition's rules come as arguments); `xpLogOfSynced` (the XP log of an Account's synced records and XP days) and `activeDaysOf`; `readRecords` and `readRecord` (a synced record read against a Core declaration); and the declarations `savedRecords`, `mixRecords`, `mixKindRecords`, `knowledgeRecords` and `progressRecords`.
- The admin may import that entry and nothing else of the Core: no composition, port or user-state schema. `admin-imports-only-contracts` in `.dependency-cruiser.mjs` allows the one entry file.
- The admin still reads its data over HTTP through the contracts' admin API: no backend or Sync change. It hands the folded Active Days, freezes and Breaks to `deriveStreak` with «today» in Europe/Kyiv, and keeps only the Ukrainian wording of these facts.

This amends ADR 0088. Everything else of it stands.

## Consequences

- A change of the Level curve, the Streak rules or the fold reaches the admin with no admin change; the fold is tested once, in the Core, at this entry, against the composition on the same records.
- The admin knows no Feature Switch and the Edition card holds no XP table, so it derives the Streak with Streak freezes on and folds with no Review cap and the Daily Goal on, as the UA Edition ships.
- Records the Core does not declare in these groups (settings, Games, Corrections worked through, Curated Collections) are still read by prefix in the admin.

## Considered Options

- **A copy of the Level curve, the Streak rules and the fold in the admin**: rejected. Copies drift, and the page exists to show what the reader sees.
- **The backend derives them and the admin API answers them**: rejected for now. It changes the API contract for numbers a pure function already gives.
- **The whole Core in the admin**: rejected. It would let the admin reach the composition, the ports and the user-state schema.
