# Review: packages/core (spec #2834, branch tip 69605a83d)

Scope: `git diff origin/main...origin/feature/2834-android-release -- packages/core`. The only change is `Onboarding.back()` (ticket #2841) and its tests (`packages/core/src/onboarding/onboarding.ts`, `onboarding.test.ts`). Line numbers are in the branch.

Checked and fine:

- No React or React Native import in `packages/core/src` (grep for `react-native`, `from 'react'`); the `Platform` type there is the contracts' Feature Switch type, not RN's. ADR 0006/0065 hold.
- No change to storage, sync, the user state schema or the content port.
- `back()` runs through `endStep`, so it cannot race `next`/`answer`/`finish` (the `ending` guard) and does nothing once finished (`onboarding.ts:357-365`, `483-489`).
- On the first step `stepAt(-1)` returns `undefined` and nothing is shown; from the Rarity Test it returns to «Рівень» with the same number and total; the steps list is the filtered `steps`, so a step left out by a switch (no first Word, no consent) is skipped going back as going forward. Tests cover all three (`onboarding.test.ts:736-770`).
- Types: no `as`, `!` or `@ts-expect-error` added.

## Blocker

None.

## Important

None.

## Nit

1. **A step answered, then gone back to and answered again, is counted twice.**
   `packages/core/src/onboarding/onboarding.ts:483-489` (with `451-454`, `461-462`, `469`, `442`).
   Scenario: an Android reader answers «Навіщо?» with A, presses Back from the next step, and answers B. The anonymous questionnaire counter (`backend.counters.questionnaire`) gets both A and B, and PostHog gets two `questionnaireAnswered`; going back over the Daily Goal appends a second `word-goal` XP record and a second `dailyGoalChanged`; skipping «Коли нагадати?», going back and choosing a time counts `none` and the bucket. The owner's «Анкета» numbers drift upward, only on Android (iOS has no Back), so iOS and Android shares are not comparable.
   Fix: either accept and document it in the JSDoc of `back()` (cheap; volumes are small), or keep the answered kinds in a `Set` within the composition and skip `count`/`track` for a kind already counted in this onboarding run. A Core test: back + re-answer sends one counter.

2. **The JSDoc says the shown step "takes a new answer", but a re-shown «Твоє перше слово» marks the Word of the Day Seen again.**
   `onboarding.ts:440`. `feed.seeWordOfTheDay()` → `markOpened` → `keep` (`feed/feed-seen.ts:78-88`) writes History and XP only when `cycle.markSeen` changes something, so a second «Беру!» earns nothing (verified); flagged only so the next change keeps it idempotent. No action needed unless a test for "back over the first Word gives no second XP" is wanted.
