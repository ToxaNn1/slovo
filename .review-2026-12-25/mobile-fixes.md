# Mobile findings N1-N10 of 25.12 — fixes

Branch `fix/mobile-findings-2026-12-25` from origin/main 3095f04. Every fix is JS only (OTA to 1.0.1). No native change, no new string, no ADR, no change of `version`, eas.json, app config, dependencies or the Studio.

## Findings

| #     | Verdict | Commit                                                                                    | Test                                                                                                                      |
| ----- | ------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| N1+N5 | fixed   | read a write made during a reopen or through a closed composition again in the latest one | `apps/mobile/src/opening.test.ts`, `apps/mobile/src/composition-reopen.test.tsx`, `packages/core/src/composition.test.ts` |
| N2    | fixed   | keep the Due Quiz picks held when marking them fails                                      | `saved/due-quiz.test.tsx`                                                                                                 |
| N4    | fixed   | let the widget's play ask belong to the Entry screen that made it                         | `entries/pronunciation-button.test.tsx`                                                                                   |
| N3    | fixed   | keep the content version of a committed Patch when the pack is not read again             | `content-update/pack-content-store.test.ts`                                                                               |
| N6    | fixed   | drop the search params of an outside link to a Dashboard Entry                            | `entries/outside-links.test.tsx`                                                                                          |
| N7    | fixed   | keep an app-level choice for the run and never write over a key that could not be read    | `edition/device-app-store.test.ts`                                                                                        |
| N8    | fixed   | write the Widget Snapshot when the app goes inactive                                      | `foreground/foreground-reports.test.ts`                                                                                   |
| N9    | fixed   | keep no media file outside the saved index when saving the index fails                    | `media/indexed-media-cache.test.ts` (the memory index moves only after the save; a failed save removes the file it wrote) |
| N10   | fixed   | opt the analytics client back in when the reader shares again before it has loaded        | `analytics/posthog-analytics.test.ts` (an SDK that applies opt-in/out and captures only once loaded)                      |
| —     | fixed   | read a write again in the value still open when a reopen fails (found by the review)      | `opening.test.ts`                                                                                                         |
| —     | style   | clear the lint errors of the findings fixes                                               | —                                                                                                                         |

N1+N5 design: one rule in `openOnce` (ADR 0237/0238), no per-screen patches. Each value reports `written` after a write; a write by a non-latest value during a reopen is read again in the new value before hand-over, after it in the latest value (in turn with reopens, so `latest()` waits); when the reopen fails, in the value still open. Core `closable` no longer drops a closed composition's user-state write (plans and Game retries still stop).

N9 leaves one case: the app killed between the file write and the index save still leaves a file outside the index (`Paths.cache` is purgeable, harm small; a fix needs a disk listing).

## Fingerprint (iOS)

origin/main `5f1795e21ea19eb32dc3d66f999ac667a6a54823`, branch `5f1795e21ea19eb32dc3d66f999ac667a6a54823`: equal.

## Checks

Lint and typecheck green. Whole suite: every workspace green (mobile 1042, core 3670) except `@slovo/backend`: three files fail on the container's Postgres ("permission denied to terminate process") and one Studio test (Word search); the diff touches no backend code, Studio untouched.

## Review (fresh subagent), left for the owner

1. `edition/device-app-store.ts`: a key whose read failed once stays unwritten for the run, even when storage works again, so `dueQuiz.held` or the game mode set later in that run are lost if the app is killed. Re-reading on `set` would write a default over a choice the device kept (the case N7 guards), so this is a behaviour choice: left.
2. `opening.ts`: a failed `changedOutside` read on a reopen is only logged; the new composition shows the snapshot it opened with until the next write or sync. Retry policy is a decision: left.
3. Note, not a bug: a closed composition's automatic writes (a feed cleanup's Seen/History) now reach the latest one and can trigger one extra read again; no double count shown.

## Trial merges (not pushed)

- origin/feature/2834-android-release: `packages/ui/src/entries/EntryKicker.tsx` — the same conflict exists from origin/main alone; this branch adds none.
- origin/staging/new-ideas: no conflicts.

## Check on an iPhone

- Pull to sync or come back from background while marking a Word: the mark stays after the reopen.
- Due Quiz offline: answers stay held, asked again later.
- Widget ▶ for the Entry already open: it plays. Today View after a session: today's data.
- Open `slovo://word/<id>?…` from outside: plain Entry screen.
- Turn sharing off and on at once in Settings: nothing visible changes.

## Owner's handbook

No feature added or changed. Optional line on the widget page: the widget refreshes when the app goes inactive, so Today View shows the session's data.
