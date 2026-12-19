---
summary: Accepted 19.12.2026. One counters rule: only the setting «Без лічильників» hides the reader's counters, and it hides every one of them everywhere, in the app and in the Widget (the Streak, XP, Level, the Badges' counts and progress, «Сьогодні зарахується…», the Daily Goal «10/10»); a Feature Switch only says whether a counter's feature exists, and the Widget's counters no longer read the `statistics` switch (amends 0066).
---

# One counters rule: only «Без лічильників» hides the counters

Proposed by ticket #2806 (parent #2752). Status: **accepted** by the owner on 19.12.2026.

**Why.** #2774 gave one Core answer of where the counters show (`countersShownOf`) and found that the surfaces hid them by different rules: the Widget hid its Streak and its Daily Goal also while the `statistics` switch was off, and the Badges screen kept each Badge's progress under «Без лічильників». A reader who hides the counters should see none, and a reader who shows them should not lose them on one surface by a switch of another.

## Decision

- **One rule.** The setting «Без лічильників» is the only thing that hides a reader's counter. It hides every one of them on every surface: the Streak and the Best Streak, XP and Level, celebrations and in-Game XP feedback (ADR 0066), the Badges' counts and each Badge's progress, «Сьогодні зарахується…», the Daily Goal «seen/goal», the Break and freeze cards, the progress Share Cards, the evening notifications and the Feed Notices that name a counter, and the Widget's Streak and Daily Goal.
- **Switches say what exists.** A Feature Switch still turns a feature off as a whole (with `xpLog` off there is no XP to show), but it never hides a counter of another feature. The Widget's counters read «Без лічильників» and the Widget's own Streak switch, no longer `statistics`.
- **One answer.** `countersShownOf` in the Core stays the one place every surface asks.
- **Not counters.** The reader's statistics numbers (the stats sheet's Seen, Favorites and Known counts, the Weekly Recap's Seen, saved and Known, the Profile's confirmed Entries by rarity and Game bests) are left as they are until the owner says otherwise.

## Consequences

ADR 0066's «Без лічильників» line now points here. The setting's explanation string («Ховає досвід, рівень і серію…») names fewer counters than it hides; a new wording goes through the owner's «БУЛО / СТАЛО».
