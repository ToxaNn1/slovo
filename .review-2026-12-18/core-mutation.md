# Mutation audit of packages/core (2026-12-18)

Stryker 10.1.1 with the Vitest runner, the versions `packages/core` already pinned (published 2026-10-23; they pass `minimumReleaseAge`). `stryker.config.js` was already in the repo. This audit adds `pnpm --filter @slovo/core test:mutation`: it is not part of `pnpm test` or the PR CI. The weekly `mutation.yml` workflow is older than this audit and stays as it is.

Each module was run on its own (`mutate: src/<module>/**`, 4 workers, static mutants ignored as in the base config). Score = (killed + timeout) / (killed + timeout + survived + no coverage).

## Score per module

| Module     | Mutants |  Before |   After |
| ---------- | ------: | ------: | ------: |
| sync       |     536 | 88.11 % | 88.60 % |
| user-state |     185 | 94.87 % | 95.38 % |
| feed       |    2292 | 88.39 % | 91.45 % |
| game       |    4572 | 87.77 % | 88.67 % |

A run of game takes over 2 hours here, so it ran in four batches of files; the numbers are merged. The other modules of the Core were not run.

Weakest files before: feed/reader-place.ts 68 %, feed/feed-eligibility.ts 70 %, feed/feed.ts 73 %, game/round-plan.ts 79 %, feed/feed-session.ts 80 %.

## The 10 worst gaps (closed by new or stronger tests)

1. `game/round-plan.ts:415-422, 325-331`: the rule "the last Round asks a weak Entry it would otherwise leave out" could be deleted with every test still green.
2. `feed/feed.ts:334-336`: a Feed Notice that goes stale stayed in the Feed. The whole `subscribeStale` block could be removed with every test green.
3. `feed/feed-eligibility.ts:98-111`: that the shown card of today's Word of the Day opens the day after the Feed follows eligibility (`keepOpening`) was untested.
4. `feed/reader-place.ts:118-199`: what the pager is told (show a page, turn, landing, the turned-out-of-sight card) was almost untested: about 30 survivors.
5. `game/round-plan.ts:79-86, 231-243`: "History is the pool only when at least 15 of its Entries make a Round" was untested; `enough` could return `true` every time.
6. `game/round-plan.ts:282, 384-388, 430`: weak Rounds already asked were not counted on a rebuild, the weak Entries left over could repeat, and a rebuild in a mode with a Round limit could repeat Entries already asked. None of it was tested.
7. `sync/exchange.ts:327`: a pull that brought only older changes could lower the latest change time the Account holds, so a device whose clock is behind would lose its next change. Untested.
8. `sync/sync.ts:181-183`: when the store failed during a sync, Sync never told the listeners that the user state may have changed. Untested.
9. `feed/kept-reader-place.ts:41, 98, 113`: restoring a kept place (a card the Language Pack cannot read, starting a new Cycle, the Word of the Day turning Seen after a reopen) was untested.
10. `game/daily-crossword.ts:244-245, 389-392` and `game/guess-word.ts:104, 427-429`: the midnight timer kept and stopped with its subscribers, `leave()` telling subscribers only when it held something, a Word that shares its primary Definition, and idioms of nearly the same meaning as the answer. All untested.

Also: `user-state/tracked-user-state.ts:105`. Nothing checked that the tracked user state passes `watch` on to the store.

Every new test was checked by hand: the mutant was applied to the source, the test failed, and the source was restored. All tests go through public seams (`openSync`, `createSyncExchange`, `openFeed`/composition, the Game APIs) with an injected clock and Random.

## Bugs found

None. No mutant exposed a wrong result in production code, and no production code was changed.

## Mutants judged equivalent or unreachable (skipped)

- `sync/exchange.ts:186, 191`: splitting a group larger than one push. A folded XP day is split to fit one record of Sync (8 KB), so no group ever reaches 500 changes.
- `sync/exchange.ts:178`: a withheld XP day keeps its deletions back. It is masked because a refused batch marks the deletions as refused along with the day.
- `sync/sync.ts:162, 173, 190, 238, 283`: redundant guards. A sign-out changes both the session count and the Account state, and a NaN hold is never held.
- `user-state/user-state-facts.ts:32, 37`, `user-state-record.ts:75, 92-96`: defensive guards against input the types already exclude. Error-message strings.
- Feed: the extra `follow()` at feed.ts:335, the guards covered by the `covers` filter in kept-reader-place.ts, and the log string at reader-place.ts:123.
- Game: the paired `left`/`weakDue` guards in round-plan.ts, the pick keys in round-machine.ts:393 (guaranteed by `wellFormed`), and `/\s+/` vs `/\s/` in correction-fit.ts.

## Left for later (weak, not addressed)

- feed: feed-session.ts 80 %, feed-screen.ts 88 %.
- game:
  - kinship.ts and distractors/grammar.ts 76 %, pairs-mode.ts 78 %, correction-fit.ts 80 %.
  - quick-question.ts 83 %. Lines 198/207/216 suggest that a double answer, or a retry after a failed mark, could give XP twice. It is unverified: it should be checked first.
  - game-offers.ts 84 %, game-moves.ts 86 %.
- Modules not run: progress, knowledge, entries, account and the rest of the Core. The weekly workflow covers them.
