# Handoff: games-forms audit (2026-11-30)

Branch `review/2026-11-30-games-forms` (from origin/main), nothing committed yet. Read-only audit; report in Ukrainian to `.review-2026-11-30/games-forms.md`, then commit (author anton, no AI mention) and push, no PR.

State

- `games-sim.ts` (real createEntries + createRoundPlanner + buildRound, 15 Rarity Ranges × 13 modes × 100 games) running in background → `$S/out100/{rounds.jsonl,summary.json}`, log `$S/sim.log` (S=/tmp/claude-0/-home-user-slovo/dda01c14-c287-5ba7-81e7-80510da552a0/scratchpad; snapshot `$S/live/snap.json`). If the scratchpad is gone, re-curl the snapshot and rerun (≈10 min).
- `games-check.py` (pymorphy3 venv `$S/venv/bin/python`) → issues.jsonl; `games-report.py` → tables + every broken Round grouped.
- Run: `$S/venv/bin/python .review-2026-11-30/games-check.py $S/live/snap.json $S/out100` then `games-report.py ... > tables.md`; paste into games-forms.md with narrative.

Findings so far (2-game pilot)

- anglicism: right sentence ≠ editor's (agreement outside `**`, «з зі щасливим кінцем», «Кожен вподобання»); cause `anglicism-mode.ts replacedIn` splices standardFormOf into nonStandard; toWordEdges swallows the case ending (кастингу→відбір).
- correction/survival/type-word/anglicism: missing highlight when nonStandardForm is a lemma and the sentence inflects it (понімати/понімаю, требувати, остановка, сільодка, смотрити, слідуючий, громадянський транспорт, дипломат конкурсу); cause `comparison.find` exact substring.
- correction distractors of other POS (взагалі, жахливо for «справка»/«кровать»).
- guess-word Synonym Rows: distractor members of other POS (різати ↔ невеликий); `synonymRound` has no POS filter.
- definitions leak the root (шляхтич/шляхти, гармаш/гармату, гончар, кульгавий, шинкар, озимина, законник, срібняк); idiom-meaning right definition repeats expression words.
- origin: only 60 Words have origin; refuses at 5–5; plan of 1–5 ≈0.7 s (O(N²) `after()` in round-plan.ts) — perf risk.
- Tips debatable second right answers: t_4ew5hn заступник, t_9jh1dr заведи годинник, t_6gglaa вибирати, t_6x6m61 ні-ні та й, t_4g7ess мусили, t_7j66m7 варто…як, t_28n291 рицар.
- Off in edition.json: pairs, survival, build-idiom, type-word, anagram, by-letters, origin.

Next: wait for sim, run check+report, manually confirm anglicism list, write report with БУЛО/СТАЛО, delete this HANDOFF.md, commit, push.
