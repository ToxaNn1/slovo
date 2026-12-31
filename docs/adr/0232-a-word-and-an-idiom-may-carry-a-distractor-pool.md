---
summary: A Word and an Idiom may carry a Distractor pool (`distractorIds`), 3 to 10 other live Entries of the same kind, picked by a writer model and tried by a blind solver in both game directions; a Round draws three at random and fills from `distractorOrder` when fewer are left; a write refuses an id that is missing, of another kind or retired; `distractorsCheckedOn` marks the day of the check and a write that changes what it read drops it; a batch is approved on a review page by a second agent's check; `outOfGame` keeps an Entry out of every game and quiz; pack format stays 14 and `openPack` requires the new table and columns.
---

# A Word and an Idiom may carry a Distractor pool

In a sample of real Rounds 9% of Guess Word, 10% of Word Meaning and 18% of Idiom Meaning had a bad wrong option: one that was also right, off-topic or of another kind of answer. Ranking by grammar, Category and rarity cannot know that two Definitions mean the same. Owner decisions of 11 and 13.12.2026 (spec #2615), beside ADR 0228.

## Decision

- **A Word or an Idiom may carry a pool**, `distractorIds`: 3 to 10 other live Entries of the same kind. A Round takes three of it at random and fills from the ranked order when fewer are left. An Entry without a pool is asked as before.
- **A write refuses an id that is missing, retired or of another kind.** An Entry retired later stays in other pools, and the Core skips it.
- **A writer model picks and another model, blind, tries to break the pool.** An option goes when it could be right in either direction (the meaning shown or the Entry shown), when it is silly beside the asked one, or when it means nearly the same as another option.
- **An option must not give itself away by form**, such as its length, its ending or a shared root. Gaps of rarity and a Definition's first word were measured and left out: they flag no more bad options than average.
- **A short pool of 3 to 5 is normal** for a small group, such as proverbs; under 3 fails.
- **`distractorsCheckedOn` marks the day of the check** on a Word, an Idiom or a Correction, also when no good pool was found, so an Entry is not checked again for nothing. A write that changes what the check read drops the mark. It only steers the next check.
- **A batch is reviewed on one page that shows every pool**, by a second agent (ADR 0146).
- **`outOfGame` keeps an Entry out of every game and quiz**, both asked and offered, for those no pool fits. The Feed, the cards and the widget show it as before.
- **The target is at most 2% of Rounds with a bad wrong option**, measured by a judge that is neither the writer nor the solver.
- **The models run only on the owner's command**, never on a schedule.
- **The Language Pack's format stays 14**, since an older build ignores the new table and columns; `openPack` refuses a pack without them.
- **No Feature Switch**: without the data nothing changes.
