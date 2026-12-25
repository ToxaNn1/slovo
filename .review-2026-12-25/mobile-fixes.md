# Mobile findings N1-N10 of 25.12 — fixes (in progress, handoff)

Branch `fix/mobile-findings-2026-12-25` from origin/main 3095f04.

## Done (one commit each, test first)

| # | Verdict | Commit | Test |
|---|---------|--------|------|
| N1+N5 | fixed | read a write made during a reopen or through a closed composition again in the latest one | `apps/mobile/src/opening.test.ts` (write while reopening / through a replaced value), `apps/mobile/src/composition-reopen.test.tsx`, `packages/core/src/composition.test.ts` (closed composition) |
| N2 | fixed | keep the Due Quiz picks held when marking them fails | `saved/due-quiz.test.tsx` |
| N4 | fixed | let the widget's play ask belong to the Entry screen that made it | `entries/pronunciation-button.test.tsx` |
| N3 | fixed | keep the content version of a committed Patch when the pack is not read again | `content-update/pack-content-store.test.ts` |
| N6 | fixed | drop the search params of an outside link to a Dashboard Entry | `entries/outside-links.test.tsx` |
| N7 | fixed | keep an app-level choice for the run and never write over a key that could not be read | `edition/device-app-store.test.ts` |
| N8 | fixed | write the Widget Snapshot when the app goes inactive (new `inactive` foreground moment) | `foreground/foreground-reports.test.ts` |

N1+N5 design: `openOnce(open(written), { readAgain })`; each value tells `written` after a write applied; a write by a non-latest value during a reopen is read again (`changedOutside`) before hand-over, after it in the latest value (in turn with reopens, so `latest()` waits). Core `closable` no longer drops a closed composition's user-state write (plans and Game retries still stop) and calls the new `written` dependency.

Fingerprint iOS on origin/main: `5f1795e21ea19eb32dc3d66f999ac667a6a54823`.

## Next (handoff)

1. N9 (`media/indexed-media-cache.ts:58-62`), N10 (`analytics/posthog-analytics.ts`): test first, fix, commit, push.
2. Fingerprint on the branch (`cd apps/mobile && pnpm exec fingerprint fingerprint:generate --platform ios`, `.hash`).
3. Full lint, typecheck, `pnpm test`; fresh subagent review of `git diff origin/main` (sync, undo, app closed mid-write); fix confirmed; checks again.
4. Trial merges (no push) with origin/feature/2834-android-release and origin/staging/new-ideas: list conflicts.
5. Finish this file (iPhone checks, handbook pages: none of the fixes adds a feature; N8 widget page may mention Today View freshness), last commit `chore: DONE mobile findings`.
