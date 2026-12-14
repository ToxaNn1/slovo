---
summary: ГРАК (uacorpus.org, copyrighted texts) and PluG (Zenodo 19482961, CC BY 4.0, public-domain texts 1816–1954) are Word sources: `source:words` asks ГРАК once per Lemma (≥ 2 s apart, cached) for its hit count and a few concordance lines, a basis for the writer that is never quoted, and looks a Lemma up offline in a PluG index built once from the files pinned by SHA-256 in the sourcing cache, never committed or shipped; a PluG sentence by a public-domain author may be kept as an Example with its author, the work and year staying in the draft's usage file; the ГРАК hit count stands beside the `wordfreq` rarity in the review report as evidence, the rarity rule unchanged (amends 0146).
---

# ГРАК and PluG are Word sources

Owner decision of 2026-12-14 (ticket #2712).

**Why.** A Word draft's Examples were written by the model from the dictionary article alone, and rarity rested on `wordfreq` only. Two corpora give real usage: ГРАК, the General Regionally Annotated Corpus of Ukrainian, and PluG, its public-domain part.

## Decision

- **ГРАК** (sketch.uacorpus.org, a volunteer project of Jena University). Its NoSketch Engine answers the concordance of `grac19a` as JSON without a login. `source:words` asks it once per Lemma, through the polite client (≥ 2 s between requests, every answer cached), for the hit count, the hits per million and five lines of eight words' context. Its texts are under copyright: a line is the writer's basis for the sense and the usual context, never quoted in an Entry. Wherever its numbers are used, the corpus is named as it asks: «ГРАК: Генеральний регіонально анотований корпус української мови (uacorpus.org)».
- **PluG** (Pluperfect GRAC, Zenodo record 19482961, CC BY 4.0): 42,000 copyright-free texts of 1816–1954. `PLuG2_texts.zip` and `PluG2_metadata.psv` are downloaded once into the sourcing cache, pinned by SHA-256 (`ff1ff139…aabe23` and `a9f79149…378494`), never committed or shipped. An index of Lemma → sentences is built from them once, offline: only texts with an author, original in Ukrainian, untranslated and in a modern orthography (no желехівка); forms are lemmatised by the morfologik dictionary of ADR 0196; each Lemma keeps its count and a few sentences with author, work and year.
- **The draft.** Each draft of `source:words` gets a usage file beside it, `words/usage/<draft file>`: the ГРАК usage and the PluG sentences. The writer reads it. A PluG sentence stays as an Example, quoted with its author, only when the author is in the public domain under ADR 0146; the Example carries the author, and its work and year stay in the usage file.
- **Rarity evidence.** The review report shows the ГРАК hit count beside the `wordfreq` Zipf and the rarity. The rarity rule of ADR 0146 is unchanged.
- The conveyor's run metrics count the ГРАК requests by name.

## Consequences

- This amends ADR 0146: an Example by a public-domain author may come from PluG as well as from a dictionary's citations.
- Each Lemma of a run costs one more request, to another host than goroh, so a run is slower by at most the ГРАК answers themselves.
- Building the PluG index takes a few minutes once per machine and some 240 MB of cache.
