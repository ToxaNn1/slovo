---
summary: The `@slovo/core/progress-derivations` entry also exports the record declarations of the saved Entries, the Mix, the Knowledge and the progress, the readers of a synced record against them and the pure fold of the XP log (`foldXpLog`, `xpLogOfSynced`, `activeDaysOf`), so the Account page keeps only the wording (amends 0218 and 0088).
---

# The admin reads an Account's records with the Core's fold

Decision of 2026-12-04, by the owner (ticket #2435).

ADR 0218 let the admin import `levelOf` and `deriveStreak` and kept the admin's own fold of the XP log as a copy of the Core's. The copy drifted: its key prefixes, record shapes and Active Day rules were the admin's own, and a change in the Core passed every Core test while the owner read another number.

## Decision

- The fold of the XP log is one pure module of the Core, `foldXpLog(records, rules)`: the latest reset marker, the Daily Goal in force, the Review and Seen-Word caps, Active Days, freezes, Breaks and the milestones. `openXpLog` folds with it; the Edition's rules (the Review cap, the Daily Goal switch) come as arguments.
- `@slovo/core/progress-derivations` exports it with `xpLogOfSynced` (the XP log of an Account's synced records and XP days), `activeDaysOf`, `readRecords` and `readRecord` (a synced record read against a Core declaration), and the declarations `savedRecords`, `mixRecords`, `mixKindRecords`, `knowledgeRecords` and `progressRecords`.
- The admin keeps only the Ukrainian wording of these facts. It still imports nothing else of the Core: no composition, port or user-state schema.

This amends ADR 0218 and ADR 0088; `admin-imports-only-contracts` in `.dependency-cruiser.mjs` still allows the one entry file.

## Consequences

- The fold is tested once, in the Core, at this entry, against the composition on the same records.
- The Edition card holds no XP table, so the admin folds with no Review cap and the Daily Goal on.
- Records the Core does not declare in these four groups (settings, Games, Corrections worked through, Curated Collections) are still read by prefix in the admin.
