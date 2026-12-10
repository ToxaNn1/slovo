---
summary: A Word draft's СУМ-11 article comes from bakustarver's СУМ-11 dump (release `ukr-ukr_SUM-11_or_1`, the tab file pinned by SHA-256, downloaded into the sourcing cache, never committed or shipped) instead of goroh's «Тлумачення» page; goroh is asked for «Тлумачення» only for a Lemma the dump lacks (СУМ-20 additions, the dump's gaps), and still for Словозміна, Синонімія and Етимологія; the article is a basis the writer rewrites, never quoted (ADR 0146), so a draft's Source names СУМ-11, not the dump (amends 0207).
---

# A Word's СУМ-11 article comes from the pinned dump

Decision of 2026-12-10, the owner's (spec #2658, the Word conveyor; research in `~/projects/WORD/reports/sum-registry-research-2026-12-10.md`).

goroh.pp.ua is the slowest part of drafting a Word: `Crawl-delay: 2`, up to four pages per Lemma, about 11 requests per ready Word on 10.12. The «Тлумачення» page is the one every Lemma asks. Since #2665 the pick already keeps only Lemmas whose key is a headword of bakustarver's СУМ-11 dump; the same file holds the whole article, offline and with no rate limit.

## Decision

- **The file.** The tab file of release `ukr-ukr_SUM-11_or_1` of `bakustarver/ukr-dictionaries-list-opensource` (zip SHA-256 `df5887bc7aefd4e02baa077d8c4796b2ea3ede27202940a9564451306170f23d`), one article per line, `<key>\t<article html>`. It is downloaded once into the sourcing cache, as the headword filter already does, and never committed or shipped, like the files of ADR 0196 and 0207.
- **The article first from the dump.** `source:words` reads a Lemma's explanatory article (Stress in the headword, part of speech, gender, labels, senses, examples) from the dump. goroh's «Тлумачення» page is asked only when the dump has no article for the Lemma: the СУМ-20 additions and the dump's gaps («прот…»–«пущ…» and others). Грінченко and ЕСУМ stay the next fallbacks (ADR 0207).
- **goroh stays for the rest.** Словозміна (stressed forms, when the draft needs them), Синонімія and Етимологія are still asked from goroh through the polite client. Dropping them is a later decision with its own measure.
- **A basis, never a quotation.** Every Entry's text is the Edition's own (ADR 0146); the article only tells the writer and the model step what the Word means. The draft's sources name «Тлумачний словник української мови в 11 томах», never the dump; no text of the dump reaches the content database or the app.
- **The rights.** The dump states no rights to the СУМ-11 text. Used only on the machine, as a basis for our own wording, it carries no more risk than reading the same article on goroh.

## Consequences

- Most Words cost one goroh request less, and a Lemma whose Word needs no stressed forms only two (Синонімія and Етимологія); the conveyor's metrics (#2662) measure the effect against the 10.12 baseline.
- The dump's article markup is parsed by its own reader, tested on fixture lines; goroh's article reader stays for the fallback.
- For А–П'ЯТЬ the basis is now the older СУМ-11 wording rather than СУМ-20's; its Soviet-era senses and examples are never carried into an Entry, and the gate's checks against the live content stay as they are.
- This amends ADR 0207: drafts come from the СУМ-11 dump first, then goroh's explanatory dictionaries, then Грінченко and ЕСУМ.
