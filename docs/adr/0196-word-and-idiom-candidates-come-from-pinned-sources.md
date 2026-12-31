---
summary: Word and Idiom candidates come from pinned sources in the sourcing cache, never committed, quoted or shipped, and only a basis for the Edition's own text (0146): Lemmas picked with no language model from `morfologik-ukrainian-lt` (LGPL, not the dict_uk data) and `wordfreq`, kept to СУМ-11 headwords, Грінченко as a second filter; drafts from the СУМ-11 dump, then goroh, then Грінченко and ЕСУМ (flagged `write-fresh`), with ГРАК lines (never quoted) and PluG sentences (public-domain authors may stay as Examples); Idioms from Номис 1864, its OCR checked and never guessed. Takes in 0207, 0229, 0235, 0236.
---

# Word and Idiom candidates come from pinned sources

An agent used to pick Lemmas from memory: tokens spent, live Words repeated, no control over rarity, and no way to tell a real saying from an invented one. Now scripts pick and ground candidates from open sources, the same way every time. Owner decisions of 19.11 to 14.12.2026; ADRs 0207, 0229, 0235 and 0236 are merged here.

Commands, versions, hashes and file formats are in `tools/sourcing/README.md` and its code.

## Every source

- **Pinned by version or hash and never in the repo.** It is downloaded into the sourcing cache; nothing of it is committed, written to the content database or shipped.
- **A basis, never a quotation** (ADR 0146). A draft names the dictionary, never the file it came from.
- **A second agent checks the candidates** before anything is written (ADR 0146).

## The sources and their terms

- **Headwords: `morfologik-ukrainian-lt`** (LGPL). The data of dict_uk itself is CC BY-NC-SA and is never read: SLOVO is a business, so even internal use could count as commercial.
- **Rarity: `wordfreq`** on the bands of ADR 0146. No language model picks.
- **uk.wiktionary** (CC BY-SA): its category tables are read as facts, no text is used.
- **The СУМ-11 dump** states no rights to its text. It is used on the machine alone, as a basis, which carries no more risk than reading the article on goroh. Its Soviet-era senses and examples never reach an Entry.
- **Грінченко, 1907–1909** (public domain), from our own OCR; no site is scraped. Its Russian gloss is never quoted.
- **goroh**, asked politely and only for what the dump lacks.
- **ГРАК**: under copyright. Its lines are the writer's basis and its counts evidence of rarity, never a quotation. Where its numbers are used it is named «ГРАК: Генеральний регіонально анотований корпус української мови (uacorpus.org)».
- **PluG** (CC BY 4.0): a sentence by a public-domain author may stay as an Example with its author.
- **Номис, 1864** (public domain). The 1993 edition is not used: its commentary is under copyright.

## Picking and drafting Words

- Dialect Lemmas are left out and archaic ones raised one rarity. Derivatives a writer would strike and old spellings of a live Word are left out.
- By default a Lemma must be a СУМ-11 headword. Грінченко works as a second filter over the modern headword list, so a misread letter never becomes a candidate.
- A draft comes from the СУМ-11 dump, then goroh, then Грінченко and ЕСУМ. One that no explanatory dictionary has is flagged `write-fresh`: the writer proves its Definition in a normative dictionary.

## Idioms from Номис

- Every word of the OCR text is checked against known word forms, and one is fixed only when exactly one reading is possible.
- **A saying is never guessed.** A doubtful one passes only after the editor repairs it against the scan, within a small limit of edits, or it is dropped.
- A saying's words may stay as printed, in modern spelling; its meaning and Examples are our own.
