---
summary: A Word and an Idiom may carry a Distractor pool (`distractorIds`), 3 to 10 ids of other live Entries of the same kind, checked by a writer model and a blind solver; Guess Word, Word Meaning, the meaning quiz and Idiom Meaning draw three at random from it first, drop retired or missing ids and fill from `distractorOrder` when fewer than three are left; a write refuses an id that is missing, of another kind or retired; a pack table `entry_distractors` under pack format 14, which `openPack` requires; `distractorsCheckedOn` marks the day a Word's, an Idiom's or a Correction's wrong options were checked and a write that changes what the check read drops it; a batch is approved on a review page that shows every pool, by a second agent's check (the owner's yes until 25.12.2026); a pool passes both game directions; a Word or an Idiom no pool fits may be kept out of every game and quiz (`outOfGame`), never asked and never a Distractor, under pack columns `out_of_game` that `openPack` requires.
---

# A Word and an Idiom may carry a Distractor pool

Decision of 2026-12-11, the owner's (spec #2615 stage 4, ticket #2686), beside ADR 0228.

A sample of real Rounds found a bad wrong option in 9% of Guess Word, 10% of Word Meaning and 18% of Idiom Meaning Rounds: an option that is also right, off-topic, or of another answer type. `distractorOrder` and `idiomMeaningMode` rank by grammar, Category and rarity; no rule can know that two Definitions mean the same.

## Decision

- A Word and an Idiom may carry a **Distractor pool**: the field `distractorIds`, 3 to 10 distinct ids (see the short pools below) of other Entries of the same kind, never the Entry's own id, or none.
- **The Round.** Guess Word, Word Meaning, the meaning quiz (Yesterday and the Due Quiz) and Idiom Meaning take three of the pool at random, after dropping ids that are retired, missing or not allowed by the Round's own rules (a shunned Lemma, an option already taken). When fewer than three are left, the rest come from today's order. An Entry without a pool is asked exactly as before.
- **A write** refuses a pool id that does not exist, is of another kind or is retired. Retiring an Entry leaves its id in other pools; the Core drops it.
- **Writing.** `tools/content write-pools` drafts pools: 20 candidates from the Core's own order, a writer model (Opus) keeps 3 to 10 by topic, answer type and plausibility, never a near-synonym; a blind solver (Sonnet, never the writer) drops each one that could be right. Nothing reaches the content store before the owner's yes on a «БУЛО / СТАЛО» (ADR 0146).
- **Storage.** A Word's and an Idiom's fields are jsonb in the content store, so there is no migration. The snapshot and the Patch carry the field; a build before it reads them as outputs (ADR 0031) and drops it.
- **Language Pack.** The table `entry_distractors (entry_id, position, other_id)`. A build before it never reads the table, so the pack format stays 14; `openPack` refuses a pack of format 14 without it, as for ADR 0228.
- No Feature Switch: without the data nothing changes.

## Amendment of 2026-12-11: the check's mark, the batch review, both directions

The owner's decisions of the same day on the Distractor algorithm.

- **The mark.** A Word, an Idiom and a Correction may carry `distractorsCheckedOn`, the ISO day its wrong options were last checked by a writer and a blind solver. With a pool, or a Correction's own Distractors, the check kept them; without, it found none good enough, so the Entry is not checked again for nothing. `write-pools` and `write-distractors` put the day of the run on each passed draft, never on a failed one.
- **A write drops it** when it keeps the saved day yet changes what the check read: a Word's Lemma, part of speech or Definitions, an Idiom's expression or Definitions, a Correction's forms or sentences. A write that brings a new day is a new check and keeps it. No field of the Language Pack and no Core rule reads it: it only steers which Entries the next check takes.
- **Both directions.** A pool is checked for every Round that draws from it: the Definition shown and the Entries offered (Guess Word, Idiom Meaning), and the Entry shown and the Definitions offered (Word Meaning, the meaning quiz), with the Entry's extra Definitions. An option that could be right in either is dropped. The blind solver asks four questions of each option, seeing the asked Entry's extra Definitions: does it fit the shown meaning, does its meaning fit the shown Entry, is it silly beside it, and which two options (the pool so far among them) mean nearly the same; any «yes» drops the option, and of two twins the one kept first stays.
- **The batch review.** A «БУЛО / СТАЛО» of pools shows every pool of the batch, the flagged ones (short, much dropped, failed) marked; the owner's yes on that page is the yes on the whole batch (ADR 0146). Amended 25.12.2026: a second agent's check stands in for that yes (ADR 0146).
- **Target.** At most 2% of Rounds of each pick game with a bad wrong option, measured on a sample by a judge that is neither the writer nor the solver.
- **Form.** The candidates leave out an Entry that would stand out by its form beside the asked one, before the writer sees them: a Definition that ends otherwise (a final period or none), one whose length gives either away (`lengthsFit`, as every Round asks) or that reads as the same; for a Word, also a Lemma more than twice as long or as short, one of the asked Word's root or like it, and one whose Definition holds the asked Lemma's root. Gaps of rarity and a Definition's opening word were measured on 7 208 judged options and left out: they flag no more bad options than average.
- **The models run on the subscription** (`claude -p`) by default; `--via api` runs them on `$ANTHROPIC_API_KEY`. They run only on the owner's command; no scheduled run.

## Amendment of 2026-12-11: short pools

- A pool holds 3 to 10 ids. `write-pools` still reads windows until the pool holds 6; once they run out, 3 to 5 good ones are a **short pool** and pass, flagged on the review page. A small group (place names, proverbs, adverbs) is expected to give one; it is no failure. Under 3 is `fail`.
- A Round still takes three of the pool and fills from today's order when fewer are left, so a short pool asks the same as a full one.
- The pool came in after the last build and update, so the lower minimum is listed in ADR 0031's `UNSHIPPED_CHANGES` once.

## Amendment of 2026-12-13: out of the games

The owner's decision of the same day, for the 51 Words and 9 Idioms the check found no good pool for.

- A Word and an Idiom carry `outOfGame`, false unless the editor ticks «Не брати в ігри» in the admin content editor. Such an Entry is never asked and never offered as a Distractor: every Game Mode, the Quick Question, the Daily Crossword, the Due Quiz and Yesterday's quiz leave it out (`inGames` in the Core), and `poolCandidates` never offers it for a pool. Yesterday shows no quiz, so no notice, for such a Word of the Day. The Feed, the widget, the cards and the lists show it as before.
- The Language Pack keeps it as an `out_of_game` column of `words` and `idioms`, `NOT NULL DEFAULT 0`, under pack format 14: a build before it neither reads nor writes the column, and a Word or an Idiom it writes stays in the games. `openPack` requires the column, as it does the Distractor pool table.
- The field only grows the API: no entry in ADR 0031's `UNSHIPPED_CHANGES`.
