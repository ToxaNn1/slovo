# Word History wave 2, 26.12.2026

**Kept: 212 new Word Histories** (p01–p09), 118–289 characters, each checked by a fresh subagent that reopened its sources. All 212 are written as **held** edits in one Агент batch `5245d797-de20-409b-8c5b-97410a35a02c` (only `history` added; every other field as the live record had it; nothing published). No Word was skipped: none had a draft or a `history` at write time.

## Numbers
- Pool: 18 221 live Words, 250 with `history`; 17 963 without it and outside wave 1's files.
- Candidates: **1 400** researched by 12 writers from source lists; written 412, dropped by writers 988 (no documented story, etymology only, definition only, no source, sources disagree).
- First check: 165 dropped; re-check of fixes: 31 dropped; coordinator: 1 dropped (зеніт: etymology, Latin letters). Duplicates across families removed by id.
- **Yield 15 %** (212 / 1 400); by family, kept / candidates: F1 purged and revived words (Хвиля 1933, Калинович–Дрінов 1935, the ґ ban) 24/32 · F4 eponyms and dated coinages 26/74 · F5 borrowed words with drift (ЕСУМ) 25/82 · F7 technology and everyday 22/56 · F6 historical terms (ЕІУ) 25/111 · F2 dated 20th-century words 18/91 · F11 world-history words 9/57 · F10 second pass on borrowed and eponyms 16/153 · F9 insults and character words 13/137 · F8 the classics' language 9/152 · F3 Грінченко against today 22/407 · F12 church words 3/48.
- Why it stops at 212: the documented lists ran dry; the last four portions gave 6–16 %, and the checkers drop most texts that rest only on a figurative sense a dictionary lists. Nothing padded.

## Cost
- Wall clock: 147 minutes from the snapshot to the held batch.
- Subagents: 37 (12 writers, 24 checkers and re-checkers, 1 picker), at most 5 at once, all on the subscription.
- Tokens, from each subagent's reported usage: 5.04 M in all = **≈ 23 800 per kept History** (18 400 for the first 93, rising as the lists thinned). The coordinator's own tokens are not visible per step and are not counted.

## Forecast for a next 500
Not reachable from the lists used here: a third wave over the same pool would yield 5–10 % at 40–60 k tokens per kept History (≈ 20–30 M tokens for 500) and would lean on dated figurative senses the checkers rightly drop. Better: about 100–150 more from new sources (uk.wikipedia once it stops answering 429; Britannica and Etymonline, on a 403 hold for most of this run; printed works on semantic change in Ukrainian that are only in PDF), at ≈ 25–35 k tokens each.

## Checks and shape
- `pnpm content check word` on the 212 full Word records with the new field: no refusal except `unique-lemma` against each record's own id (`check` treats a record as a new add).
- Coordinator shape fixes after the checks, facts unchanged: Latin words removed from three texts (інерція, профан, кокотка; mixed-script rule) and the opening «У словнику Грінченка» varied in 12 of 19 texts so it does not repeat.
- Hosts: uk.wikipedia answered 429 and stayed on an hourly hold most of the run; Britannica, Etymonline and a dozen media and academic hosts answered 403 and were left alone for an hour each; sum.in.ua was unreachable. Pages went through a throttled cache (one request per host every 2 s); nothing fetched is committed.

## Departures from the brief
- Held edits went through the same content write API client `pnpm content edit` uses, but from a one-off script outside the repo that opens one batch for all 212, because `edit` opens a batch per record (212 cards in the Черга контенту). No repo code changed.
- Every `history` has 1–2 sentences, as ADR 0146 asks (the brief allowed up to 3).

## Ten best
- паляниця (F7-1): Flatbread's name became a wartime friend-or-foe password; vivid and instantly retellable.
- дотепник (F3-1): Once a skilled craftsman, now a joker; cleverness moved from deeds to words.
- розрада (F3-1): Meant quarrel and discord, now means comfort: a near-complete reversal.
- даремний (F3-1): "Gifted, free" became "futile"; the gift-horse proverb makes it stick.
- мазепинець (F2-1): Mazepa's followers, then a slur for any Ukrainian; Bahriany's school memory.
- комірник (F10-1): From homeless poor living in unheated sheds to warehouse keeper.
- дрезина (F11-1): Started as a bicycle's ancestor, ended up on railway tracks.
- екстраординарний (F10-1): An "extraordinary professor" was merely off-staff, without a chair; delightfully counterintuitive.
- піднос (F7-2): A tray once meant a bribe; the court proverb puns perfectly.
- вирва (F8-1): Bride's brother's wedding ransom turned into a bomb crater; startling leap.

## Weakest kept
- мегера (F4-1): Retold dictionary definition: a Fury's name means a quarrelsome woman.
- цербер (F4-1): Textbook myth-to-guard transfer, nothing surprising; repeats the мегера frame.
- бережина (F1-1): Only says it was replaced; no meaning change, repeated repression frame.
- горбовина (F1-1): Same "Soviet policy replaced it, dictionary still lists it" template; thin.
- кельнер (F5-1): Essentially etymology plus definition: German cellar keeper, now a waiter.
