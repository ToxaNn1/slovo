---
summary: Accepted 18.12.2026. An outside change (a sync pull that wrote a record, a Patch, a changed Feature Switch) no longer reopens the composition; the shell calls the one entry `changedOutside()` and the composition reads its records again in place, keeps the Game in play and the open onboarding until they end, and writes the Widget Snapshot itself, so every handle a caller holds stays live; on the backend, Sync's "later change wins" becomes one pure server-core function the Postgres adapter only feeds and writes, with no second store adapter (amends 0041).
---

# The composition takes an outside change itself

Proposed by ticket #2753 (spec #2747, feed 1 and backend 5). Status: **accepted** by the owner on 18.12.2026. ADR 0041's changed signal now points here.

**Why.** The Core keeps the user state in memory, so today the shell answers every outside change by throwing the composition away and opening a new one (ADR 0041, the changed signal; three triggers in `apps/mobile/src/shell/lifecycle.tsx`). The shell then has to know what lives only in the composition: `busy()` in `apps/mobile/src/sync/background-sync.ts` holds a reopen while a Game or the onboarding is open, the Widget Snapshot is written again by hand after each reopen, the Reader's Place is lifted out of the composition to survive it, and every undo must find "the composition open now" again (`useUndo`). One caller missed that rule: the Collection undo wrote to a closed composition and did nothing (fixed in #2767). Each new handle a screen keeps across a toast or a sheet can repeat that bug.

## Decision

- **One entry.** The composition gains `changedOutside(): Promise<void>`. The shell calls it on each of the three triggers in place of a reopen; nothing else in the shell knows which state survives.
- **Read again in place.** Each module that keeps records in memory reads them again from its ports and tells its subscribers only when what it shows changed. The composition and its modules stay the same objects, so a handle taken before the change (an undo, a `DeletedCollection`, a subject a screen subscribed to) stays live. The order and the parts that read again are the composition's internals.
- **Busy stays inside.** The Game in play and the open onboarding are not read again under the reader; the composition reads them once they end, as `busy()` does now. The other modules read at once.
- **The Widget Snapshot is the composition's.** It writes the Snapshot after a read that changed it, through the port it already has; the shell's hand-written rewrite goes.
- **The Reader's Place** may stay where it is (it already outlives a reopen, ADR 0013); nothing needs it moved.
- **Reopen stays for a new Edition or a sign-out only**, where the whole user state is another one.
- `useUndo` and `Opening.opened()` in undo paths then become unneeded and go in the same change.
- **In force for the sync trigger first** (#2753): a sync that wrote calls `changedOutside()`, and a failed one is logged and falls back to the reopen; the Patch and the Feature Switches keep the reopen, `busy()` and `useUndo` until a later ticket moves them.

## Backend: one pure merge, no second adapter

Sync's "the later change wins" lives twice in the Postgres adapter (`apps/backend/src/sync/user-records.ts`, in JS for the limit count and in SQL for the upsert) and the Core hands the limit to the adapter as a `refuse` callback. The merge becomes one pure function in `packages/server-core/src/sync`: given the records kept for the pushed keys and the push, it answers the winners, the count after the push, the refusal over the limit and the tombstones to prune, with the tie rule written once. The adapter reads the kept records for those keys in its transaction and writes what the function answers, deciding nothing itself. The function is tested in server-core with no Postgres.

A second (memory) adapter for the store ports is not made now: once the rule is a pure function the ports only read and write rows, and a fake of a row store would test little that the Postgres tests do not.

## Considered options

- **Keep the reopen, harden each caller** (every handle re-resolves the composition open now): rejected; it keeps the rule in every caller, and the bug in #2767 shows one is always missed.
- **Per-trigger entries** (`pulled()`, `patched()`, `switchesChanged()`): rejected; the shell would again pick what each trigger touches.
- **A memory adapter for every server-core store port**: deferred; worth it only for a port whose rules stay in the adapter after the merge moves out.

## Consequences

- A sync, a Patch or a switch no longer resets anything the composition holds but the records it reads, so a screen keeps its sheet, toast and scroll.
- Each module needs a read-again path that the tests cover through the composition's public interface with the memory ports (a write behind its back, then `changedOutside()`).
- The work is several tickets: the Core entry and module reads, the shell switch-over and the removal of `busy()`/`useUndo`, then the server-core merge.
