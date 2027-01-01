---
summary: The Core owns the user-state keys, encoding, migrations and sync marks; adapters store text records by key.
---

# The Core owns the user-state schema; adapters store text records by key

The user state lives behind a narrow Core port: get a text record by key, list the records with a prefix, write a batch whole or not at all. The Core owns the keys, the encoding and the version; an adapter only keeps records, so it needs no migrations, and one contract suite holds every adapter to the same behaviour.

## Decision

- **Each record is declared once**, in the `records.ts` of its domain, and a registry collects them. A value that does not fit its schema reads as absent.
- **One record per thing**, never a list that two devices would change apart, so sync can merge record by record (ADR 0041). A new record needs no migration.
- **Migrations only go forward.** A shipped step is never edited or removed, each is written with its version, and a schema newer than the app is refused and left untouched.
- **A record that syncs never changes its encoding**, since an older app on another device reads it. A new encoding takes a new key.
- **Each record has a sync mark**: `device-only`, `union`, `highest`, or none for last write wins (ADR 0041). A key this app does not declare comes from a newer one, and sync keeps it as it is. The marks are in the code; a list here would go stale.
- **The Sync queue is records too.** A write of a synced record writes its pending change in the same batch, signed in or not. Every feature shares the one tracked user state, so no write goes around it.

## What a merge must not break

- A Seen mark counts only for the Cycle it names, so a device offline since an older Cycle cannot carry its marks into a new one.
- An Entry of a Collection whose own record is absent reads as absent, and nothing deletes it: the Collection may still be on its way, and a tombstone would win over it.
- A Mix with no Category reads as the Edition's default, so a merge never empties the Feed.
- An empty list of notification times is stored as empty; an absent one means the default.

## State kept in memory

- The Cycle, the Word of the Day, History and the Game read their records once and keep them, so the Feed never waits for a read. The shell opens one of each per session; a second instance would miss the first one's changes.
- **Memory changes only after the write succeeds.** A change returns its records and a commit step, so a caller can write them with its own records at once.
- **One exception: a phone that takes no write, such as with a full disk, can still be read.** What the composition writes as it opens, and what the Feed writes as the reader reads and a local day starts (the Word of the Day, the Cycle, an Entry Seen with its History, XP and archive day, the Reader's Place, the Active Day, the Feed Notices), is reported when refused and held in memory for the app run. It is tried again ahead of each later write, with the time it was made at, and a record someone else wrote meanwhile stays as they wrote it. A choice the reader makes (a Favorite, a Setting, a mark) is still refused, and a read that fails still fails. An app that quits before there is room loses what was held. `user-state/held-writes.ts` holds it.
- An Entry joins History in the same write as its Seen mark. History has a cap, and the oldest goes in the write that passes it.
- The Word of the Day also looks at the Reserved Words during the session: only they say which Word the morning notification carries.

## Rejected

- **SQL tables per feature, or a queue table**: the schema would leave the Core, and the queue would not share the batch. Look again if a feature needs queries JavaScript cannot handle.
- **One document for everything, or one record for a list**: every change rewrites it all, and conflicts cannot be settled per record.
- **Changing a synced encoding in a migration**: a shipped app cannot learn it.
- **Clearing Seen when another device changes the Cycle**: the device cannot tell which marks came with it.
- **Deleting orphaned Collection entries**: the Collection can arrive hours later.
- **Writing a Category back into an empty Mix**: both devices would do it and race.
- **Tracking changes only while signed in, or in each module**: a change would lose its time, or be forgotten.
- **The Cycle writing its own changes**: callers need them in one write with theirs.
- **Holding every refused write**: a reader's choice would look kept and be gone after a relaunch.
- **Going on without the write, holding nothing**: what was read would be lost even when room comes a minute later.
- **Reading the user state on every question**: the Feed asks on every card.
