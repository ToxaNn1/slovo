# Etymology r5: rarest live Words of the uk Edition

Snapshot: live, `https://api.slovoapp.org`, Edition `uk`, 25.12.2026.

| Step | Words |
| --- | --- |
| Asked: rarity 5, not retired, no `etymology` | 2637 |
| goroh «Етимологія» page exists | 781 |
| With a matching ЕСУМ article (headword or listed variant) | 748 |
| Written | 655 |
| Skipped by the writer | 93 |
| Dropped by the checker (bad) | 29 |
| **In `final.json`** | **626** (ok 591, fix 35) |

- Fetch: one shared PoliteClient, 2 s, `keepNotFound`, no 403/429 or other block in the whole run.
- Writer skips (93): no article meaning fits our definition (wrong homonym), origin given as unclear with no real version, an empty article, or only a list of cognates.
- Checker drops (29): a claim not in the article (19), a wrong homonym or base word (6), a guess stated as fact (2), a wrong source language (1), a Russian dialect form shown as Ukrainian (1).
- Fixes (35): small language and style corrections by the checker, with no new facts.
- Every text was checked by a fresh subagent against the article alone. A script then checked the format: 62–177 characters, apostrophe ʼ, no brackets, asterisks or abbreviations, at most one word in Latin script.
- Russian is named only in 14 loans from or through Russian, where the article says so.

Defaults taken
- "Active" means not retired; `outOfGame` Words are included. That gives 2637; without them it would be 2535.
- Branch `review/2026-12-25-etymology-r5` as the brief names it.
- Openings still repeat: «Утворене» starts 153 of the texts. They are fine one by one but could be varied more when merged.
- Nothing was written to the content base. No dictionary text is in the repo.
