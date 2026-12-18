---
summary: Idiom candidates may come from Номис, «Українські приказки, прислів'я і таке інше» (1864, public domain) through `pnpm source:idioms --from nomis`; archive.org's OCR text `nomis1864_djvu.txt` is pinned by SHA-256 and downloaded into the sourcing cache at run time, never committed or shipped; every word is checked against the word forms of `morfologik-ukrainian-lt` (ADR 0196), an OCR confusion is fixed only when exactly one known form comes out, a saying with an unknown word is flagged for an editor who repairs it against the scan or drops it, never guessed; the saying's text may be kept, its meaning is written in our own words (ADR 0146); nothing reaches the content database before the owner's yes on a candidate list.
---

# Idiom candidates come from Номис 1864

Owner decision of 2026-12-14 (ticket #2713).

**Why.** Idioms came from agents' memory and the owner's book: no numbers, no sections, no way to tell a real saying from a made-up one. Номис's collection of 1864 holds some 14 000 numbered sayings in thematic sections, and it is in the public domain. The 1993 edition (Ізборник) is not used: its commentary is under copyright and the site refuses bulk download.

## Decision

- **The source** is archive.org's OCR text of the 1864 book, item `nomis1864`, file `nomis1864_djvu.txt`, pinned by its SHA-256. It is downloaded at run time into the sourcing cache (`<cache>/idioms/`) and never committed, quoted in the repo or shipped.
- **The reader** splits the OCR into sayings, each with the section of the chapter's index and its number: a printed number is an anchor, an unnumbered saying counts on from the last anchor (`2580+3`). Номис's source abbreviations («Ном.», «Бер.»), footnotes and notes in parentheses are left out; the riddles are not read.
- **The OCR check.** Every word is looked up in the word forms of LanguageTool's `morfologik-ukrainian-lt` (LGPL 2.1 or later), the dictionary ADR 0196 pins, read into the same cache. Before the lookup the text is put right where nothing can be lost: Latin look-alikes become Cyrillic, and the old spelling is modernised where the meaning stays («-цця», «-цьця» → «-ться», the conjunction «и» → «і»). An unknown word is tried with the OCR's usual confusions (п/и/н, і/ї/и, е/є, ш/щ, «іі» for «п»), at most two, and fixed only when exactly one known form comes out; every fix is listed beside the candidate. A saying that keeps an unknown word or a stray mark is flagged.
- **Never guessed.** A flagged saying reaches the candidates only through the editor's review file: a fix that repairs the OCR against the scan (at most 3 edits or a fifth of the text, and a word the dictionary lacks kept only when the OCR text has it), or a drop with its reason. A fix that rewrites the saying is refused.
- **Candidates** are deduplicated against the Idioms of the content snapshot and against each other. An obvious saying is dropped as the obvious-content rule does. The candidate list goes to the owner; nothing is written to the content database before the owner's yes (ADR 0146).
- **Text and meaning.** A saying's own words may be kept as Номис printed them, modernised as above. Its meaning, examples and every other text of the Idiom are written in our own words (ADR 0146).
