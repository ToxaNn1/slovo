# Handoff: word-badges-code (28.12.2026)

Goal: a tap on a badge of a Word's card turns the card over (mock-up variant В), and one badge hops. Branch `claude/1228-word-badges-code`, base `origin/staging/new-ideas`.

Done and pushed: the Core, contracts, strings, switch `wordChips`, records, ADR 0246 (4dafd68a1, b1ee5f90e, 7fcee28a6). Tests of contracts and core are green; ui and mobile were not run. 919746818 is an empty STUCK commit.

Open: every screen, nothing started. The plan is `.handoff/plan.md`.

Next:

1. Build the screens by the plan.
2. Review with `rn-reviewer`, fix; merge the newest `origin/staging/new-ideas`; lint, types, `pnpm deps`, `pnpm test:affected`.
3. Delete `.handoff/`, then the empty commit `chore: DONE word-badges-code` with the report in Ukrainian; name the handbook page «Бейджі слова» there.

Owner's permissions: "Push only branch claude/1228-word-badges-code, plain git commit, no AI attribution; no PR, merge, OTA, build or live data. Do not open other sessions. Ask nothing: decide technical things yourself."
