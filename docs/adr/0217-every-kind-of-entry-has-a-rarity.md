---
summary: Corrections, Idioms, Synonym Rows and Tips carry an optional rarity 1–5 too, set by the editor's judgement with no `wordfreq` (Idiom how well known, Synonym Row how rare its members, Correction how sneaky the mistake, Tip how hard the rule), and the Rarity Range filters every kind wherever it filters Words; an Entry whose rarity is not written yet stays in every range; Moods, the Rarity Test, the rarity-5 Badge, the Profile's counts by rarity and the Daily Crossword stay on Words; nullable `rarity` columns under pack format 14 (supersedes the "Words only" parts of 0156 and 0146); a Rarity Range top of 1 filters Corrections as 2, since a live Correction is written of rarity 2 or more (0228).
---

# Every kind of Entry has a rarity

Decision of 2026-11-29, by the owner.

ADR 0156 lets the Rarity Range filter Words alone, and ADR 0146 gives a rarity to Words alone: «Entries of other kinds have no rarity and are not affected». A reader who sets «від 3 до 5» still gets «Котра година?» and «на протязі року», which every reader knows, between rare Words. The owner wants the range to mean the same for every card.

## Decision

- **Every kind has a rarity, 1 to 5.** A Word keeps its rarity as before (ADR 0146). A Correction, an Idiom, a Synonym Row and a Tip get an optional `rarity` of the same scale, meaning per kind:
  - an Idiom: how well known the expression is, 1 every speaker knows it, 5 almost nobody does;
  - a Synonym Row: how rare its members are, 1 every member is ordinary, 5 almost every member is rare;
  - a Correction: how sneaky the mistake is, 1 everyone knows it is a mistake, 5 even educated speakers make it without knowing (**amended by ADR 0228:** a write refuses a live Correction of rarity 1);
  - a Tip: how hard the rule is, 1 everyone keeps it, 5 a fine point few know.
- **The editor's judgement sets it.** `wordfreq` is not required for these kinds: an expression, a mistake or a rule has no Lemma to count. The editor proposes the rarity with a one-line reason for 1 and 5, and nothing is written before the owner's yes (ADR 0146). Amended 25.12.2026: a second agent's check stands in for that yes (ADR 0146).
- **The Rarity Range filters every kind** wherever it filters Words: the Feed, notifications, widgets and every Game Mode take only Entries within it. The Corrections a Word's card links follow the same rule, as they follow the Mix.
- **A top of 1 filters Corrections as 2** (amended 10.12, PM-10, formerly ADR 0231). A live Correction is never of rarity 1 (ADR 0228), so «лише 1», which the Rarity Test sets for a reader who knows none of its Words, would empty «Обери правильне» and «Впиши слово». A Correction is filtered with the top lifted to 2 when it is 1; every other range and kind as before, and the Settings bars still read «лише 1». The refusal for too few Corrections names both causes: «Розшир «Рідкість» або поверни категорії виправлень».
- **An Entry whose rarity is not written yet stays in every range.** Until the editor writes it, the field is left out, and the Entry is eligible as before. A reader never loses a kind because its rarities are not written yet.
- **What stays on Words.** The Rarity Test (it asks Lemmas), the Daily Crossword (it is made of Words), the Badge of the first right Game answer on a rarity-5 Word, the Profile's confirmed learned Entries by rarity and a Mood's rarity band, which orders Words of its band first. Search stays outside the range, as before.
- **Storage.** The contract has an optional `rarity` on the four kinds (input and output schemas); Postgres keeps it in the record's `fields` with no migration; the Language Pack has a nullable `rarity` column on `corrections`, `idioms`, `synonym_rows` and `tips` under pack format 14, and `openPack` refuses a pack built without it (as with ADR 0211 and 0214). `PATCH_FORMAT` stays 3: an older app drops the field from its output schema.

This supersedes the "Words only" parts of ADR 0156 (the range affects Words alone) and ADR 0146 (only Words carry a rarity). Everything else of both stands, the Word rarity rules of 0146 included.

## Consequences

- The range starts to act on a kind only as the owner approves its rarities; with none written, nothing changes for the reader.
- A narrow range can leave a kind with few Entries in the Feed; the kind's turn then goes to another kind, as for any kind with none left.
- The admin editor shows a «Рідкісність» field for each of the four kinds, with what each rarity means for it.

## Considered Options

- **An untagged Entry counts as rarity 1 or 3**: rejected. It would hide whole kinds from readers with a raised bottom before the editor wrote a single rarity.
- **A required rarity, written in one migration**: rejected. Nothing is written before the owner's yes, and the drafts need review first.
- **Moods and the Profile's counts on every kind**: left for later. They read rarities the content does not have yet, and the Profile's counts would mix scales of different meaning.
