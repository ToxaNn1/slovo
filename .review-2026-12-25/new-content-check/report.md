# New content check, 25.12

Independent check of 2576 new records before publishing. Read-only: nothing was written to the content database and nothing was acted on.

## Cards read

| Kind | Cards | Parts |
|---|---|---|
| Words (`w`) | 253 | 13 |
| Phraseologisms (`a`) | 586 | 30 |
| Phraseologisms (`b`) | 1737 | 87 |
| Total | 2576 | 130 |

Dictionary evidence: СУМ-11 dump (sha256 verified), 252 of 253 Word articles found, 14913 phraseologisms indexed.

## Findings (61, all verified)

| Kind | Findings | Confirmed | Refuted | Unclear |
|---|---|---|---|---|
| Words | 23 | 15 | 6 | 2 |
| Phraseologisms `a` | 11 | 5 | 4 | 2 |
| Phraseologisms `b` | 27 | 15 | 7 | 5 |
| Total | 61 | 35 | 17 | 9 |

By finding kind (confirmed / refuted / unclear): language 10/1/0, rarity 9/0/0, example 6/5/0, meaning 4/1/3, expression 1/5/4, synonym 3/3/1, option 1/1/0, etymology 1/0/1, calque 0/1/0.

Proposed actions: fix 55, option 2, drop 4 (2 Words, 2 `b`). Details in `findings.json`; not filtered.

## Doubles

223 candidate pairs checked: 13 `same`, 210 `different`. The 13 are in `doubles.json`.

## Failed parts

None. judge 130 of 130, pairs 5 of 5, verify 4 of 4, each in one run; no subscription limit was hit.

## Models

- judge: `claude-fable-5-2` (accepted, no fallback)
- pairs and verify: `claude-opus-5-6`
- Subscription only, no API key.
