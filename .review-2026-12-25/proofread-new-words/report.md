# Proofread of new Words, 2026-12-25

Snapshot: `GET https://api.slovoapp.org/v1/editions/uk/content/snapshot` on 2026-12-25 (kept outside the repo). Read-only: nothing was written to the content database, no code changed.

- Words read: 1509 of 1509 (portions 38 of 38, ~40 Words each).
- Findings: 466. Confirmed 254, refuted 175, unclear 37.
- Findings dropped because "was" is not an exact fragment of the live field: 0.
- Verdicts that cite goroh.pp.ua: 315; the rest rest on the verifier's own knowledge.

| class | total | confirmed | refuted | unclear |
|---|---|---|---|---|
| synonym | 362 | 219 | 115 | 28 |
| stress | 33 | 0 | 32 | 1 |
| meaning | 22 | 4 | 15 | 3 |
| grammar | 17 | 11 | 6 | 0 |
| typo | 12 | 9 | 0 | 3 |
| tag | 12 | 5 | 6 | 1 |
| example | 4 | 2 | 1 | 1 |
| etymology | 4 | 4 | 0 | 0 |

## Method

- One fresh proofreading subagent per portion with the brief's rubric word for word; findings in `findings/pNN.json`.
- A second fresh subagent per one to three portions saw the Entry and the proposed fix, not the "why", and gave the verdict (`findings/pNN.verdicts.json`). goroh.pp.ua was queried through a shared limiter (one request per 2 s, stop on 403/429, blocks by «Велика мовна модель» dropped); it never returned 403 or 429.
- Two dictionary senses: both stay; a fix that drops a valid sense is refuted.

## Not checked

- Rarity, category, distractors, recordings and illustrations (outside the rubric).
- Refuted and unclear items are kept in `verified.json` for the owner; only `confirmed` ones are proposals for a «БУЛО / СТАЛО».
- Verdicts without a goroh source rest on model knowledge alone; etymology was checked only for obvious factual errors.
