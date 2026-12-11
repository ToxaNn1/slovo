---
summary: A Word and an Idiom may carry a Distractor pool (`distractorIds`), 6 to 10 ids of other live Entries of the same kind, checked by a writer model and a blind solver; Guess Word, Word Meaning, the meaning quiz and Idiom Meaning draw three at random from it first, drop retired or missing ids and fill from `distractorOrder` when fewer than three are left; a write refuses an id that is missing, of another kind or retired; a pack table `entry_distractors` under pack format 14, which `openPack` requires.
---

# A Word and an Idiom may carry a Distractor pool

Decision of 2026-12-11, the owner's (spec #2615 stage 4, ticket #2686), beside ADR 0228.

A sample of real Rounds found a bad wrong option in 9% of Guess Word, 10% of Word Meaning and 18% of Idiom Meaning Rounds: an option that is also right, off-topic, or of another answer type. `distractorOrder` and `idiomMeaningMode` rank by grammar, Category and rarity; no rule can know that two Definitions mean the same.

## Decision

- A Word and an Idiom may carry a **Distractor pool**: the field `distractorIds`, 6 to 10 distinct ids of other Entries of the same kind, never the Entry's own id, or none.
- **The Round.** Guess Word, Word Meaning, the meaning quiz (Yesterday and the Due Quiz) and Idiom Meaning take three of the pool at random, after dropping ids that are retired, missing or not allowed by the Round's own rules (a shunned Lemma, an option already taken). When fewer than three are left, the rest come from today's order. An Entry without a pool is asked exactly as before.
- **A write** refuses a pool id that does not exist, is of another kind or is retired. Retiring an Entry leaves its id in other pools; the Core drops it.
- **Writing.** `tools/content write-pools` drafts pools: 20 candidates from the Core's own order, a writer model (Opus) keeps 6 to 10 by topic, answer type and plausibility, never a near-synonym; a blind solver (Sonnet, never the writer) drops each one that could be right. Nothing reaches the content store before the owner's yes on a «БУЛО / СТАЛО» (ADR 0146).
- **Storage.** A Word's and an Idiom's fields are jsonb in the content store, so there is no migration. The snapshot and the Patch carry the field; a build before it reads them as outputs (ADR 0031) and drops it.
- **Language Pack.** The table `entry_distractors (entry_id, position, other_id)`. A build before it never reads the table, so the pack format stays 14; `openPack` refuses a pack of format 14 without it, as for ADR 0228.
- No Feature Switch: without the data nothing changes.
