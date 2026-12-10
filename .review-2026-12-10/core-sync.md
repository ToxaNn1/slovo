# Review 2026-12-10: Core and the sync path

Read-only review of `origin/main` at `af4c886`. The build 12 cut (`81f5c47b2`) differs from it in `packages/core` only by 10 added lines in `game/` (correction mode), so every finding below applies to build 12 too.

Scope: `packages/core` (local date, Streak, Active Days, XP log and its fold, Daily Goal, user state, migrations, Account session, Sync scheduler and exchange), the mobile storage adapter and Sync wiring, and the backend's `sync` push and pull (`packages/server-core/src/sync`, `apps/backend/src/sync`).

Proof method: each finding was traced through the code; finding 1 was also reproduced with a throwaway vitest built on the `exchange.test.ts` harness. That test was not committed.

## Findings

| #   | Severity                | Confidence        | Summary                                                                                                   |
| --- | ----------------------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | data loss               | high (reproduced) | A fresh install that opens the app before signing in resets the Account's Feed Cycle to 1 on every device |
| 2   | wrong behaviour (minor) | medium            | Steady reading in the foreground can exceed the Sync rate limit, so syncing pauses for up to 10 minutes   |
| 3   | minor (doubtful)        | low               | A device offline across more than 20 000 tombstones can miss a deletion, or bring a deleted record back   |

### 1. A fresh install resets the Account's Feed Cycle (data loss, high, reproduced)

- `packages/core/src/feed/cycle.ts:130-132`: on its first open, `openCycle` writes `feed.cycle = { id: 1, seed }` through the tracked user state, so it gets a pending change stamped with the current time.
- `packages/core/src/feed/records.ts:84`: `feed.cycle` has no sync mark, so the default `last-write-wins` applies. Almost every other record written at launch is `device-only`. A bare launch with every feature on leaves exactly one pending synced change: `feed.cycle`. I checked this with a throwaway test.
- `packages/core/src/sync/exchange.ts:343-348`: on the first sync, the pull keeps the device's pending change because its time is later than the Account's (`waiting.changedAt > changedAt`). The push then replaces the Account's record, and every other device pulls it. The first-sign-in rule (change time 0) does not help, because it only covers records that have no pending change yet.

Scenario: the reader is in Cycle 3 on phone A, with hundreds of Seen marks `feed.seen.* = 3`. They reinstall, or install on a new phone B, launch it (the Feed or onboarding opens the composition) and then sign in. B pushes `{ id: 1 }` with a time later than when A started Cycle 3. A pulls it. On both devices the Cycle is now 1 with B's seed, so:

- every Seen mark of Cycle 3 reads as not Seen (`cycle.ts:135-139`), and the whole Edition comes back as unseen;
- the Starter Words come first again, and `isFirst()` is true;
- the next `start()` deletes all the old marks (`cycle.ts:196-201`), so the progress through Cycle 3 is gone for good.

No extra XP is earned: the Seen-Word XP ids are in the log. The reading progress, though, is lost on the Account and on every device.

Reproduction: phone at Cycle 3 syncs; a day later a fresh device runs `openComposition`, then `sync()`; the phone runs `sync()`. Result: the server holds `feed.cycle = { id: 1 }` with the newer `changedAt`, and the phone holds `feed.cycle = { id: 1 }` with `feed.seen.w_one = 3`.

Fix direction (not applied): give the Cycle a merge mark that keeps the higher `id` (like `highest`), or write the first Cycle without tracking, so the first-sign-in rule lets the Account win.

### 2. Steady reading can exceed the Sync rate limit (minor, medium)

- `packages/core/src/sync/sync.ts:11, 248-256`: a sync starts 5 s after the last tracked write while the app is in the foreground. Each sync is at least one pull, plus one push when changes are pending.
- `packages/server-core/src/sync/sync.ts:23`: a Session may make 120 requests in 10 minutes.

Scenario: someone reading one card every 6–10 s writes Seen and History records each time. That starts a sync after each card, about 60–100 syncs and 120–200 requests in 10 minutes, so the 121st gets a 429. Sync then holds for `Retry-After`, up to the rest of the window. Nothing is lost, but:

- the other device sees the changes up to 10 minutes late;
- the server logs a stream of 429s for ordinary use.

I proved this by counting, not on a device.

### 3. Tombstone pruning can drop a deletion for a long-offline device (minor, doubtful)

- `apps/backend/src/sync/user-records.ts:98-118`: only the latest 20 000 tombstones per Account and Edition are kept (ADR 0205).
- The XP fold deletes many `xp.*` rows a day, so tombstones pile up at roughly one per XP action.

Scenario: device B stays offline across more than 20 000 newer tombstones (months of active use on A). A tombstone for a last-write-wins record that A deleted (a Favorite, a Knowledge Mark) is gone before B pulls, so:

- B keeps the record, and the two devices disagree;
- if B also has an older pending change of that key, its push finds no row and brings the deleted record back on the Account.

This needs a very long offline period, so I mark it doubtful.

### Design notes (not defects, documented in ADR 0041)

- After a sign-out the device keeps its words and pending changes. The next Account to sign in on that device, even a different person's, gets all of them pushed in. That is the rule as written, but on a shared phone it is a privacy question.
- On a fresh install, the reader's onboarding choices (Rarity Range, text size, theme) carry real change times. They win over the Account's settings on sign-in, which follows ADR 0041 "changes made while signed out keep their time". Only `feed.cycle` (finding 1) is written without a choice by the reader.

## Areas found sound

- **Local date, DST and midnight** (`local-date.ts`): day bounds handle a skipped midnight and a repeated one, the cache is keyed by time zone, and the mobile clock re-reads the time zone at most once a second. No defect.
- **Streak** (`progress/streak.ts`): freezes, Breaks, a gap up to yesterday, and the clock going back (Best Streak "ahead") are all handled. A Set of dates de-duplicates freezes made on two devices.
- **Active Days and day turn** (`active-days.ts`, `feed/day-change.ts`, `composition-day.ts`): the day turn runs in turn and reads `todayKey` once per report.
- **XP log, fold and Daily Goal** (`xp-award.ts`, `xp-days.ts`, `daily-goal-days.ts`, `daily-goal-words.ts`):
  - fixed ids (crossword, Review answer, goal met, Seen Word) de-duplicate across devices;
  - XP days are addressed by their content, and a pull never applies union tombstones;
  - the day of a record is fixed when it is written.
- **Tracked user state** (`tracked-user-state.ts`): a pending change is written in the same batch as its record; `deleteSent` keeps a newer change; ADR 0215 keeps a clock that is behind from losing.
- **Exchange** (`sync/exchange.ts`): each page is applied with its cursor in one write, a cursor that does not move ends the pull, deletions are pushed first, an XP-day deletion is held back with its day, and refusals are remembered per change.
- **Sync scheduler** (`sync/sync.ts`): one drain at a time; an ended Session's cursor is forgotten after its last sync; a 401, a 429 and a refusal each take their own path.
- **Backend push and pull**: pushes are serialised by a lock on the Account row, so no sequence number becomes visible out of order and the cursor cannot skip a record. Change times are cut to the server's time, and a tie keeps the stored record.
- **Storage and migrations** (`user-state.ts`, `user-state-schema.ts`, mobile `user-state-sqlite.ts`): each step and its version are written in one exclusive transaction, an interrupted upgrade resumes, a newer schema is refused untouched, and a store that fails to open falls back to memory with Account and Sync closed.
- **Account session** (`device-session.ts`, `session-check.ts`, `sign-out.ts`, `untold-sign-outs.ts`): an offline sign-out is local at once and told later, `endedSessions` guards against stale answers, and a Keychain Session left by a reinstall is forgotten through the installed marker.
