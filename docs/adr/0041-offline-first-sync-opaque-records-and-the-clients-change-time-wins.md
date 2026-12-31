---
summary: Offline-first: the backend keeps opaque records, devices exchange changes, the client's change time, cut to the server's, wins. Amended by 0205, 0208, 0215, 0238.
---

# Offline-first sync: opaque records, and the client's change time wins

The app always reads and writes a local database and never waits for the network. With an Account it syncs in the background. The Core owns the user-state schema and marks how each record syncs (ADR 0013); this ADR says what the backend keeps, how devices exchange changes and which of two changes wins.

**Amended by** ADR 0205 (how much an Account keeps, deletions sent first), ADR 0208 (the limits of one record live in the contracts), ADR 0215 (a change is timed past the latest one the device knows), ADR 0237 (the composition takes an outside change itself) and ADR 0238 (when a sync starts).

## Decision

- **The backend keeps records without knowing what they mean**: key, JSON value or tombstone, change time, sequence number. Every merge rule is the Core's, so a new kind of record needs no backend deploy.
- **The client's change time wins**, not the time of arrival, so a device offline for days loses to what the reader did since on another. A tie keeps the kept record. A time ahead of the server's is cut to it, so a fast clock cannot win for good. A change that loses is no error.
- **The server's sequence number is the cursor.** Pushes of one Account run one at a time, so a pull cannot pass a number still being written.
- **Deletions are kept as tombstones**, so an earlier change from another device cannot bring a record back.
- **The Account comes only from the Session**; Editions' records stay apart.
- **A push is kept whole or not at all**, and its limits are counted inside its transaction.
- **A value's depth is checked by a loop**, not by Zod's recursion, which a deep value would overflow into a 500.

The limits live in the contracts and in the `sync` domain of `packages/server-core`.

## The device

- **One sync is a pull, then a push.** A failure stops it where it is, and the next one resumes and doubles nothing: a sent change is deleted only while it still holds what was sent.
- **The record's mark decides a merge.** No mark: last write wins, a tie to the Account. `union`: days are added and a tombstone of a day is ignored. `highest`: the higher is kept, whichever changed later, and a tie takes the Account's, so every device shuffles a Cycle alike. `device-only`: never leaves the device.
- **A key this app does not know is kept and never pushed back**: a newer app wrote it.
- **The first sync of a Session** gives every record that has no pending change the time 0: the Account wins wherever it has a value, and the push adds what it lacks. This lives in the queue, so an interrupted first sync still finishes later.
- **Pulled records do not go through the tracked write**, or they would be sent back as newer changes. Sync's writes take turns with the reader's.
- **History is trimmed after the last page**, so every device keeps the same entries.
- **The end of a Session forgets the cursor, not the words**, and only once no sync of that Session runs.
- **A failure is quiet.** The status line shows the last sync that went through; the next moment tries again. A 401 ends the Session.

The Streak is derived from the synced XP log (ADR 0066), never stored, so a merge always gives the right number. Notification times stay per device.

## Rejected

- **The backend merging by kind**: a deploy in step with every app change.
- **The time of arrival, or the client's time without a cut**: old changes, or a wrong clock, would win.
- **A cursor of change times**: device times repeat, and a late change would sit behind it.
- **A transaction per change, or no lock**: half a push, or a record a pull never sees.
- **Deleting on a tombstone**: another device's earlier change would bring the record back.
- **`TOO_MANY_RECORDS` as 413 or 422**: the request is well formed; it conflicts with what is kept.
- **The Session's token as a limit's key**: anyone who reads the table could sign in with it.
- **Comparing values as text**: `jsonb` reorders keys, so every pull would report a change.
