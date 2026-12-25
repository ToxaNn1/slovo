# Corrections wave 25.12 (uk)

Status: in progress, handed off (session 1 reached its context limit after sourcing).

## Done (session 1)

- Live at start: 379 Corrections (482 records with the retired ones). No queue listing in the tools.
- `candidates-1.txt`: 316 forms. `pnpm source:corrections` on goroh «Слововживання»: 207 `no-entry`, 5 already live (`existing-entry`), 104 with an article (11 ready, 93 `missing-data`, mostly no example pair). Those 104 are `sourced-1.txt`.
- `guide.md`: the writer and checker rules (record shape, ADR 0146/0217/0228).
- Helper used: a СУМ-11 lookup over `loadSumArticles` (tools/sourcing), a `tsx` script in /tmp/wave, never committed.

## Handoff: next steps

1. `pnpm source:corrections .review-2026-12-25/corrections/sourced-1.txt --edition uk --out /tmp/wave/src` (≈4 min) to get the goroh articles again; `missing-data` drafts still name the standard form and are usable as the source; the example pair is written by us anyway.
2. 104 is short of 200: write `candidates-2.txt` (≈250 new forms, none from candidates-1 or live; goroh keys are mostly single words or short fixed phrases from «Мова – не калька», Антоненко-Давидович, «Уникаймо помилок»), source it, add the hits.
3. Writers (≈25 records each, ≤5 at once) per `guide.md`, then a fresh checker per portion (pass/fix/drop), then `content verify` on the sourced drafts, `content check correction`, `content have`, `content add` held in batches of ≈50, `--description "Виправлення 25.12"`.
4. final.json + this report, last commit `chore: DONE corrections`.
