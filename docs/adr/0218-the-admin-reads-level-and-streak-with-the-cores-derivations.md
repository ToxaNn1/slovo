---
summary: The owner admin may import one Core entry, `@slovo/core/progress-derivations` (`levelOf`, `deriveStreak`, pure functions with no port or state), so the Account page shows an Account's Level and Streak as the app derives them; every other Core module stays out of the admin (amends 0088; widened by 0222 with the fold of the XP log and the record readers).
---

# The admin reads Level and Streak with the Core's derivations

Decision of 2026-11-29, by the owner (ticket #2236).

ADR 0088 lets the owner admin import the contracts alone. The Account page (ADR 0213) now shows an Account's Level, Streak, Best Streak and Streak freezes left. These are never stored (ADR 0066): the app derives them from the XP log. Written again in the admin, the curve of the Levels and the freeze rules of the Streak would drift from the app's, and the owner would read numbers the reader never sees.

## Decision

- The Core has one more entry point, `@slovo/core/progress-derivations`, which exports `levelOf` and `deriveStreak`: pure functions of their arguments, with no port, store or state.
- The admin may import that entry and nothing else of the Core; `admin-imports-only-contracts` in `.dependency-cruiser.mjs` allows it alone.
- The admin still reads its data over HTTP through the contracts' admin API: no backend or Sync change. It reads the Active Days, the freezes and the Breaks from the synced XP log with the Core's fold (ADR 0222), and hands them to `deriveStreak` with «today» in Europe/Kyiv.

This amends ADR 0088. Everything else of it stands.

## Consequences

- A change of the Level curve or the Streak rules reaches the admin with no admin change.
- The admin folds the XP log with the Core's own fold (ADR 0222), not a copy.
- The admin knows no Feature Switch, so it derives the Streak with Streak freezes on, as the UA Edition ships.

## Considered Options

- **A copy of the Level curve and the Streak rules in the admin**: rejected. Two copies drift, and the page exists to show what the reader sees.
- **The backend derives them and the admin API answers them**: rejected for now. It changes the API contract for numbers a pure function already gives.
- **The whole Core in the admin**: rejected. It would let the admin reach the composition, the ports and the user-state schema.
