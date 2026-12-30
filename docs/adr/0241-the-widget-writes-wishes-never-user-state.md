---
summary: Accepted 25.12.2026. The heart on the widget appends a Widget Wish to `widget-wishes.json` in the App Group; the app applies the wishes through Favorites at its opening and each return, the latest wish of an Entry winning. The widget never writes user state. Android's widget writes nothing at all.
---

# The widget writes wishes, never user state

Status: **accepted** by the owner on 25.12.2026, with the widget's package (`widgetButtons`).

**Amended (2026-12-30, #2834).** Android's widget has no buttons, so it writes no Widget Wishes and no other file: it only reads the Widget Snapshot.

**Why.** The heart on the widget adds an Entry to the Favorites without opening the app. The widget's process can't do that itself: the user state lives in the app's database behind the Core, a write to it counts the Community Counters and queues a Sync change, and two processes writing it would need a lock and a second copy of those rules in Swift. Until now the widget only read the Widget Snapshot.

## Decision

- **The widget writes one file**, `widget-wishes.json` in the App Group: a JSON list of Widget Wishes, `{entryId, favorite, at}`, `at` an ISO 8601 instant. Its App Intent reads the file, appends a wish and writes it back atomically. It writes nothing else, and never the Widget Snapshot. Besides it, the Widget Quiz keeps the state of its own question in `widget-quiz.json` (the large one in `widget-quiz-large.json`) in the App Group, which is no user state and which the app never reads.
- **The app applies them** at its opening and on each return to the foreground. It first applies and deletes `widget-wishes.taken.json` if one is left, then renames `widget-wishes.json` to that name, applies it and deletes it. A wish the widget appends meanwhile lands in a new file, so none is lost; a crash between the steps applies a file twice, which changes nothing.
- **The Core decides** (`widget.applyWishes`): for each Entry the wish with the latest `at` wins; it adds the Entry through Favorites when the reader wants it there and it is not, and takes it out when they don't and it is. So a wish is an ordinary change of the Favorites: it counts and syncs as a tap on the heart in the app does, and gives no XP, no Knowledge Mark and no Active Day. Then the app writes the Widget Snapshot again.
- **The file is outside data**: the contracts parse it once where it enters (`parseWidgetWishes`). A missing or broken file reads as no wishes and a broken wish is dropped, so a bad file never stops the app.
- **The widget draws the heart** from the latest wish of the Entry in the file if there is one, and otherwise from the snapshot's `favorites`, so the heart answers the tap before the app has run.

## Consequences

- A wish reaches the Account, and the other devices, only after the app was opened once.
- A change of the same Entry made in the app after a wish and before the app applied it loses to the wish; the window is the time from the tap on the widget to the app's next opening on the same device.
- The widget's other actions that change nothing of the reader's (the sound, the share, the next question of the Widget Quiz, the tapped option) keep their state in the widget and need no wish.
