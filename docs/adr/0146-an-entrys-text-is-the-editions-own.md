---
summary: Every Entry's text is the Edition's own plain Ukrainian, nothing copied from a dictionary, `sources` «Власна лексикографічна редакція», authors only from the public domain; a Word's rarity by `wordfreq` Zipf on bands of the collection, +1 for archaic or dialectal, the editor ±1 with a reason; a second agent's check before every write (it replaced the owner's yes on 25.12.2026), retiring still needs his yes; the editorial rules per kind: Words, Corrections, Idioms, Synonym Rows, Tips, new content; an old dictionary text not yet rewritten is a quotation of one sentence with its source. Amends 0090; takes in 0094; amended by 0196, 0217, 0220.
---

# An Entry's text is the Edition's own

Entries used to ship whole dictionary articles, with their abbreviations, their reference lists and Examples by protected authors. The owner wants text that is the Edition's own work, easy to read and free of any claim by a rights holder.

**Amended by** ADR 0196 (where candidates and drafts come from), ADR 0217 (every kind may carry a rarity; how a Word's is set stays here) and ADR 0220 (an Агент's write is a held Draft). Amends ADR 0090.

This ADR is the one place of the editorial rules, so it is longer than others.

## Every kind

- Every Definition, meaning, explanation, etymology and history is written by the Edition in plain modern literary Ukrainian. Nothing is copied from a dictionary: no sentence, no construction, no abbreviation.
- `sources` is `[{ "title": "Власна лексикографічна редакція" }]`, with no address and no dictionary name. Dictionaries are the editor's working material.
- An Example or a Literary Use by an author stays only when the author died 70 or more years ago and the sentence is apt, not coarse or bleak, and cleaned of brackets and «..» cuts. It may come from a dictionary's citations or from PluG; ГРАК lines are never quoted.
- Every text is in Unicode NFC and matches its schema before it is shown or written.
- **A second agent that did not write the text checks every row against its source**, and what stays doubtful is dropped (owner, 25.12.2026; this replaced his own yes). The write goes as a held Batch he publishes. Retiring an Entry still needs his yes.

## Words

- `primaryDefinition` is one or two sentences; `extraDefinitions` stays `[]` for a Word of one meaning.
- `etymology` and `history` are one or two sentences a reader without linguistics follows, with no brackets, references or language abbreviations. Without reliable data the field is left out, not invented; `history` stays where `categoriesRequiringHistory` asks for it, and its facts are checked against a reliable source, since none is shipped.
- 2 or 3 Examples, at least one the Edition's own, without `author`, whose context shows the meaning.
- `rarity` runs from 1 «чув, не вживаю» to 5 «майже ніхто не знає». It starts from the Zipf of the Lemma in `wordfreq` (`uk`): 2.5 or more → 1, 1.93 to 2.5 → 2, 1.48 to 1.93 → 3, above 0 → 4, absent → 5. `archaic` or `dialectal` adds 1, at most 5. The editor may move it one step and says why. An absent Word is never left on 5 blindly: when an ordinary speaker knows it (дзвонар, худорлявий) it goes down one or two steps, with the reason.
- The bands split our own collection in fifths. General-vocabulary bands put 63% of the Words on 5, since every Word here is rare and `wordfreq` counts only the exact form.
- 1 to 4 synonyms, apt, clear and literary, with no narrow dialect words or surzhyk. Synonyms and antonyms are of the Word's part of speech and in the base form, with no notes, asterisks or abbreviations. A thing with no direct synonym or antonym keeps `[]`; no made-up phrase stands in.

## Corrections

- One non-standard form and one standard equivalent; any other standard variant is named in the explanation.
- The two forms agree in case, number, gender and tense.
- The explanation is one or two plain sentences that say why, without officialese or linguistic terms: a calque, surzhyk or russianism is a language error, an anglicism an undesirable borrowing with an apt equivalent. The other types give their own reason the same way.
- The example pair shows the standard form in a sentence, beside the non-standard one where a contrast helps.

## Idioms

- `idiom` is a fixed phrase that is not a whole sentence; `proverb` is a whole sentence with an instructive or figurative conclusion.
- Each is explained by its real figurative meaning and has a modern Example in which it sounds natural.
- No new `placeName`: they are not gathered or added, and the shipped ones are retired (owner, 18.11).

## Synonym Rows

- 5 to 12 members of the dominant's part of speech, in the base form, mixing neutral, bookish, colloquial and coloured tones.
- No repeats, narrow dialect words, surzhyk, old phonetic variants of one word or loose associations.

## Tips

- The rule reads in 3 to 5 seconds: what to say and what to avoid. It is about live speech (etiquette, verb government, prepositions, stress), not rare spelling exceptions.
- When the avoided form is standard in another meaning, that goes in `exceptions`.
- At least one Example of the right use, and one for each exception.

## New content

- About 30% more candidates than needed are gathered, with no officialese, Soviet abbreviations or medical Latin.
- Words and Idioms come from the sources of ADR 0196, Idioms also from the phraseological dictionary, goroh «Фразеологія» and Франко; Corrections from OnlineCorrector, «Мова — ДНК нації» and Словотвір; Synonym Rows from the synonym dictionaries; Tips from Пономарів, Авраменко, Караванський and the current Правопис.
- Each candidate is checked against the live content, exact matches and words of the same root dropped; Stress, gender, part of speech and inflection are checked against ВЕСУМ or goroh.

## Entries not yet rewritten

An old text taken from a dictionary is a quotation until it is rewritten: at most one sentence, always with its source, never a whole article. For a protected author's Example the Edition's own sentence is preferred; a quotation stays only as one sentence that names its author and work. «Умови користування» name the quoted dictionaries until the rewrite is done. No check enforces this; it binds editors and reviewers.

## Rejected

- **Quoting trimmed to one sentence, for good**: the text would stay the dictionary's.
- **Dictionary names in `sources` as references**: the shipped text no longer comes from them.
