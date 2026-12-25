# Correction wave guide (uk Edition). Work only in /tmp/wave, never in the repo.

A Correction = one non-standard form people really use + ONE standard equivalent, explanation, example pair, 3 own Distractors, rarity.
Record JSON (exact keys):
{"id":"c_xxxxxx","nonStandardForm":"...","correctionType":"calque|officialese|surzhyk|russianism|anglicism|paronym","standardEquivalents":["one item"],"explanation":"...","examplePair":{"nonStandard":"... **form** ...","standard":"... **form** ..."},"categoryId":"conversation|home|work|shop|transport|school|leisure-media","sources":[{"title":"Власна лексикографічна редакція"}],"literaryUses":[],"distractors":["a","b","c"],"rarity":2..5}

Rules (ADR 0146, 0217, 0228):
- Text in plain, living Ukrainian, our own words; never copy a dictionary sentence. No officialese, no linguistic jargon. Apostrophe ʼ or ' as in live content (use ').
- standardEquivalents: exactly one, same case/number/gender/tense as the form; other variants go into the explanation.
- explanation: 1-2 short sentences, says WHY (calque/surzhyk/russianism = language error; anglicism = needless borrowing with an apt Ukrainian word; paronym = look-alike of another meaning, say both meanings).
- examplePair: same sentence twice; the form and its standard bold with **..**; standard sentence grammatical.
- distractors: 3 distinct texts in the exact grammatical form the bold slot of the standard sentence needs, plausible there but clearly wrong in meaning; never the standard form, another normative variant or the non-standard form; no near-copy of the answer; similar length.
- rarity (how sneaky): 2 most people know it is wrong; 3 common, not obvious; 4 educated speakers often miss it; 5 almost nobody notices. Never 1.
- Never invent a fact. The norm must hold: if СУМ-11 (run `/tmp/wave/bin/sum <word>`) lists the "wrong" form as normal in that sense, or the 2019 orthography allows it, or it is only rarer / a matter of taste -> drop.
