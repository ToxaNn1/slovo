# SLOVO mobile bug hunt — 2026-12-25

Read-only review of `origin/main` at `23f0997`. Scope: `apps/mobile`, `packages/ui`, `apps/widget` on iOS. Android (`feature/2834-android-release`) and the Studio are left out. No code changed. Throwaway tests (jest in `apps/mobile`, vitest in the content-update probe) proved the findings marked "test"; all were deleted, none committed. Swift was traced, not run.

Verdicts: **CONFIRMED** — the defect is on today's main; **PARTLY** — the reported case is fixed, part of the defect remains; **FIXED** — gone on today's main.

## Re-check of the 2026-12-10 findings

| # (10.12) | Finding                                                                                     | Verdict | Evidence on today's main                                                                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1         | A deleted Collection opens an empty screen (`saved/collection-board.tsx`)                   | FIXED   | #2785: `gone` at `collection-board.tsx:129` shows `GoneCollection` (`:135`). Residual, not worth a ticket: an outside link to an unknown id that carries `?created=1` still draws the empty board, because `created` keeps `gone` false until the Collection is seen. |
| 3         | A patched pack is overwritten on any open failure (`content-update/launch-pack.ts`)         | FIXED   | `launch-pack.ts:70-74`: a transient SQLite failure (`packFailureIsTransient`, `:26-36`) rejects and keeps the pack; every other failure is reported to `onReplaced` before the copy.                                                                                  |
| 4         | Double Collection share request (`saved/collection-sharing.ts`)                             | FIXED   | `collection-sharing.ts:89, 106-109`: the `asking` ref blocks a second tap before the next render; a closed sheet drops the late answer. A close, reopen and tap while the first request runs still makes a second request; that is the documented behaviour.          |
| 5         | Launch counted twice on a cold start in the background (`foreground/foreground-reports.ts`) | FIXED   | `foreground-reports.ts:65, 93`: `inBackground` replays the `background` moment right after a late `launch`, so the launch Visit ends (`sessionEnded`) and sync, switches and counters are stopped before the return.                                                  |
| 6         | Empty Widget Mode timeline (`apps/widget/EntryTimeline.swift`)                              | FIXED   | #2754: `EntryTimeline.swift:112-116` returns `.after(timeline.reload)` for every mode, so an empty timeline is built again at midnight.                                                                                                                               |
| 9         | `search/<id>` keeps `?back=` (`entries/entry-link.ts`)                                      | PARTLY  | `entry-link.ts:11-12` now covers `search` and `saved/words-of-the-day`. The dashboard Entry route `/word/<id>` (`app/(home)/word/[entryId].tsx`) is still missing: see N6.                                                                                            |
| 12        | The Data export cache file left when `write` throws (`share/device-share.ts`)               | FIXED   | `share/share-file.ts:24-33`: `writeToCache` now runs inside the `try`, so the `finally` deletes the partial file.                                                                                                                                                     |

Also fixed and checked in passing: 10.12 #2 (media download with no timeout). `device-media.ts:57-60` now goes through `createMediaFetcher` with `REQUEST_TIMEOUT`.

## New findings

Severity: **high** means data loss a reader hits in normal use. **medium** means wrong state or lost work in a short window or on a storage error. **low** means rare, latent or cosmetic.

### N1. A write made while the composition reopens is missing from the new composition — CONFIRMED, medium

- **Where:** `apps/mobile/src/opening.ts:137-151` (`reopenWhenSettled`: `open()` reads the user state, then `change` and `close(old)`). The hooks that write through the composition the screen was drawn with: `saved/favorites.ts:30-33`, `saved/collections.ts:55-62, 98-117, 128-136`, `knowledge/marks.ts:28-36`, `dashboard/dashboard.ts:98-103`, `mix/mix.ts:84-97`. Only `undo.ts`, `collection-undo.ts` and the Dashboard reveal go through `latest()`.
- **Scenario:** the composition reopens when a remote Feature Switch changes (at launch, on each return, and every 2 minutes in the foreground) or when a Patch lands (`shell/lifecycle.tsx:75-135`). A reopen reads every eligible Entry again and takes about a second. If the reader acts in that second, the write reaches SQLite but the new composition read the records before it. The reader can tap the heart, mark a Word, or create, rename or delete a Collection. Once the new composition takes over:
  - the heart is empty again;
  - a deleted Collection comes back;
  - a new Collection is missing from the grid, while the app has already navigated to it.

  Nothing reads the user state again (`changedOutside` runs only after a sync), so the wrong state lasts until the next launch. A later write from the stale view can then overwrite the record.

- **Evidence:** a jest test over `renderOverComposition(...).startReopen()`: `useFavorite('w_one').toggle()` during the reopen, then `after.favorites.has('w_one')` is `false` (expected `true`).
- **Smallest fix:** count user-state writes between the start of `open()` and `change()`. If any happened, `await value.changedOutside()` on the new composition before handing it out. About 15 lines, in `opening.ts` or `reopenComposition`. OTA.

### N2. Due Quiz drops the reader's answers when marking them fails — CONFIRMED, medium

- **Where:** `apps/mobile/src/saved/due-quiz.ts:94-105`.
- **Scenario:** the reader answers questions in «Перевір себе» and closes the sheet. `settle()` empties `held.current` before `answerAll`. If `knowledge.setAll` rejects (SQLite busy past its timeout, disk full), `.catch` only logs, and `.finally` stores the empty list. The answers are gone from memory and from the app store, against the code's own "kept until marked" promise. The Words stay due, so the reader's work is silently lost.
- **Evidence:** a jest test: `setAll` rejected once, the store held `[]` (expected one pick).
- **Smallest fix:** in the `.catch`, put the picks back: `held.current = [...picks, ...held.current]`. 1–3 lines. `answerAll` skips Words that are no longer due, so a retry is safe. OTA.

### N3. Content store keeps a stale content version after a committed Patch — CONFIRMED, medium-low

- **Where:** `apps/mobile/src/content-update/pack-content-store.ts:39-43` (`apply`).
- **Scenario:** `applyPatch` commits, and the pack is now at v+1. The state is then read again; if that read throws (for example "database is locked"), `apply` rejects and the in-memory state stays at v. For the rest of the run:
  - every check, at once and every 15 minutes, asks for a Patch since v, which no longer applies, and fails silently;
  - the composition is not reopened, so the reader sees the old records;
  - the media of retired rows is not evicted;
  - Mistake Reports carry the wrong content version.

  A relaunch heals it.

- **Evidence:** a vitest test with the reader mocked so that the state read fails once after the commit: `contentVersion()` returned 1 (expected 2).
- **Smallest fix:** if the read again fails, take the state from the Patch just committed (`patch.contentVersion` and its ETag), then let listeners and `patchApplied` run. About 5 lines. OTA.

### N4. Widget ▶ is silent when it opens the Entry already on the Entry stack — CONFIRMED, medium

- **Where:** `apps/mobile/src/entries/entry-screen.tsx:79-89`, `entries/pronunciation-button.tsx:110-121, 182-187`, trigger `entries/replace-open-entry.ts:52-61`.
- **Scenario:** with `replaceOpenEntry` on and the app running, the reader opens Entry A and goes home. The widget still shows A, and the reader taps its ▶. The `/entry` stack is replaced with a new A screen, which asks to play A while it renders. The old A screen then unmounts in the same commit, and its cleanup clears the ask by the same id. The card opens without sound, so ▶ looks broken. This happens only for the same Entry; any other Entry plays.
- **Evidence:** a jest test over the real `ScreenStack` and `useReplaceOpenEntry` logged `init w_a#2 | cleanup w_a#1 | card-effect w_a#2`.
- **Smallest fix:** make the ask owned by the screen: `playWhenShown` returns a token, and `forgetPlayWhenShown(token)` clears the ask only when it is still that token. About 8 lines. OTA.

### N5. A write through a composition that has just closed is dropped while memory still changes — CONFIRMED (trace), low

- **Where:** `packages/core/src/composition-closable.ts:35-42` (`unlessClosed` resolves without writing), with `opening.ts:149-150`. The widest window is `progress/store-review.ts:22-36` (a 1.5 s timer).
- **Scenario:** a handler that still holds the old composition after `close(old)`, before React re-renders with the new one, updates memory, but its write is a silent no-op. If the store-review timer spans a reopen, the system rating request shows but the ask is never recorded, so the 120-day rule restarts.
- **Smallest fix:** `unlessClosed` rejects once closed, so `keep` logs the failure and the module leaves memory as it was. Better: route late writes to `latest()` together with N1. Small. OTA, but in Core, so its tests are in `packages/core`.

### N6. An outside link to `/word/<id>` keeps its search params — CONFIRMED, low (security, spoofing)

- **Where:** `apps/mobile/src/entries/entry-link.ts:11-12` (`entryPath` lacks `word`), `outsidePath` at `:92-93`.
- **Scenario:** the dashboard's Entry route `app/(home)/word/[entryId].tsx` is not in the Entry pattern. An outside link to it therefore goes to Expo Router with its search params, so text from outside the app can become the label of «Назад». This is the class of 10.12 #9, on a route the fix missed. It cannot fake a Seen Entry or a History item.
- **Smallest fix:** add `word` to the alternation in `entryPath`, with one row in `outside-links.test.tsx`. 1 line. OTA.

### N7. The app store's fallback does not keep a choice for the run — CONFIRMED (trace), low

- **Where:** `apps/mobile/src/edition/device-app-store.ts:9-27`; together with `edition/active-edition.ts:37-42`.
- **Scenario:** the doc says "a choice lasts the run" when storage fails. In fact `set` swallows the error and keeps nothing, and `get` turns a failed read into `undefined`. The Due Quiz picks (N2) are therefore not kept even for the run. Once a second Edition ships, a single failed read makes `chooseActiveEdition` treat the kept Edition as absent and overwrite it with the device language's one. That is latent today, with one Edition.
- **Smallest fix:** add an in-memory `Map` overlay that `set` writes first and `get` reads first, and tell a failed read from an absent key, so the Edition choice is not overwritten. About 10 lines. OTA.

### N8. Widget in Today View or Notification Center shows data from before the session — CONFIRMED (trace), low

- **Where:** `apps/mobile/src/foreground/foreground-reports.ts:74-78`, `shell/lifecycle.tsx:63-65`.
- **Scenario:** the reader adds a Favorite or Sees the Word of the Day, then pulls down Notification Center and swipes to Today View. AppState goes only to `inactive`, so no `background` moment comes and no Widget Snapshot is written. The widget there shows the old data until the app really goes to the background.
- **Smallest fix:** write the snapshot on `inactive` too. About 3 lines. OTA. The cost is a schema parse of the snapshot on every inactive, so the owner should decide whether it is worth it.

### N9. A media file can drop out of the on-disk index and never be evicted — CONFIRMED (trace), low

- **Where:** `apps/mobile/src/media/indexed-media-cache.ts:58-62`.
- **Scenario:** `put` updates the in-memory index before `writeIndex`. If that write fails (disk full, the app suspended), memory lists the file but disk does not. After the next launch the file is on disk but outside the index, so it is never counted toward the limit or evicted. `Paths.cache` is purgeable by iOS, so the harm is small.
- **Smallest fix:** assign `index` only after `writeIndex` succeeds. 2 lines. OTA.

### N10. Analytics opt-out racing a quick opt-in drops one event — CONFIRMED (trace), low

- **Where:** `apps/mobile/src/analytics/posthog-analytics.ts:79-85, 125-126`.
- **Scenario:** the reader turns sharing off and at once back on. `optOut()` is not awaited, so the next `track` sees `optedOut === false` and skips `optIn`. The opt-out then lands and drops that one event. The privacy direction is safe: nothing is sent while the reader is opted out.
- **Smallest fix:** a local `optedOut` flag, set synchronously in `optOut`/`optIn`. About 5 lines. OTA.

## Checked and refuted

The following are guarded:

- double submit of the Collection name sheet (`useNameSubmit`);
- double «Додати собі» on a Collection Link;
- double copy of a Curated Collection;
- double start or end of a Break;
- Due Quiz double marking after a kill;
- concurrent Collection writes (`inTurn`, serialised SQLite writes);
- corrupt stored JSON (zod `safeParse` falls back to empty);
- duplicate or excess notifications (at most 29 pending, under the iOS limit of 64);
- concurrent update checks;
- reopen and retry ordering;
- setState after unmount;
- onboarding double taps;
- stale WAL files after the bundled pack is copied over;
- the Spotlight hand-over order (`spotlight-hand-over.ts`, serialised);
- the sync read again (`background-sync.ts`);
- Swift decoding and the timeline index bounds;
- «Назад» from a Category card opened over Search.

Not verified: whether iOS fires a notification set for a local time that a DST change skips.

## Summary

| #   | Severity      | Verdict           | Fix size     | Ships |
| --- | ------------- | ----------------- | ------------ | ----- |
| N1  | medium        | CONFIRMED (test)  | ~15 lines    | OTA   |
| N2  | medium        | CONFIRMED (test)  | 1–3 lines    | OTA   |
| N3  | medium-low    | CONFIRMED (test)  | ~5 lines     | OTA   |
| N4  | medium        | CONFIRMED (test)  | ~8 lines     | OTA   |
| N5  | low           | CONFIRMED (trace) | small (Core) | OTA   |
| N6  | low, security | CONFIRMED (trace) | 1 line       | OTA   |
| N7  | low           | CONFIRMED (trace) | ~10 lines    | OTA   |
| N8  | low           | CONFIRMED (trace) | ~3 lines     | OTA   |
| N9  | low           | CONFIRMED (trace) | 2 lines      | OTA   |
| N10 | low           | CONFIRMED (trace) | ~5 lines     | OTA   |

Of the seven 10.12 items asked for, six are FIXED and one is PARTLY (#9, through N6). No finding needs a native build. No crash and no high-severity data loss was found. N1 and N2 are the ones a reader can hit with lost work.
