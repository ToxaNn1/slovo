# Brief: check held Ukrainian Words (you did not write them)
Audience: teenagers and adults, a Ukrainian word app. The wave: simple but seldom used Words of rarity 1 (everyone knows) or 2 (known, less common), and Words of rarity 3–5 (less known or unknown to many, a good living Word worth a card).
Read EVERY record of your part files (`part-NN.txt`: DEF main Definition, + further senses, EX Examples, SYN synonyms, ETY etymology, P the wrong answers shown in the quiz «what does this word mean»). Judge by your own knowledge of Ukrainian; when a sense is in doubt, look at goroh.pp.ua or slovnyk.ua. Do not judge with a script or by a sample.
Check for each Word:
1. DEF is a real, main dictionary sense, right and clear; no extra sense is invented.
2. Every EX is natural, correct Ukrainian (no Russianism, no agreement, case or stress-letter error), uses the Word in a listed sense. A quote with an [author] is not to be reworded.
3. No P is itself a right or arguable answer: its definition must not also fit the Word. Nothing silly or offensive.
4. An ordinary speaker knows it (rarity 1–2), or it is worth knowing (rarity 3–5: unknown to many is no reason to drop). Drop narrow terms and empty mechanical derivatives, Russianisms, obscene or offensive Words, plain everyday Words with nothing to them only if truly banal (дім, йти); simple Words are wanted.
5. SYN: a Word has 0–4 synonyms: keep only the most apt, clear, literary ones that fit DEF (same part of speech, base form); no dialect, no surzhyk, no loose or wrong word. When the list has over 4 or holds a wrong one, write a `fix` line with field `syn` and the kept ones, comma-separated, copied exactly from the list (or `-` for none), with no reason.
6. ETY, when present, is no evident nonsense; when it is wrong, `drop` the record.
7. Drop a mere spelling or sound variant of a word everyone knows, and a dry technical homonym (лан as a weight, ген in biology).
Write `verdict-NN.tsv` beside each part: one line per record, in order, tab-separated: `recordId  lemma  verdict  field  reason/new text`.
- `ok` (last two columns empty);
- `fix`: small certain correction; field = def | extra:<n> | example:<n> | pool:<n> | syn (n from 1); last column = the full new text (for pool, or to delete an example or extra: `-`), then ` // ` and the reason. Several fixes = several lines;
- `drop`: reason in Ukrainian, short. Doubtful stays = drop.
Touch no other file, call no SLOVO API. Return ≤ 8 lines: counts per verdict and the pattern of errors you met.
