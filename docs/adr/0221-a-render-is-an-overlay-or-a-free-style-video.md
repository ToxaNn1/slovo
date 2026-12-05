---
summary: Amends ADR 0219 decision bullet 4: a Scenario is no longer drawn by a `packages/studio-scenes` composition; a Render is made from an uploaded video with our overlay or from a free-style video, and a Scenario's video is made as a free-style video; the Scenario's player preview is gone.
---

# A Render is an overlay or a free-style video

Decision of 2026-12-04, ticket #2427 (spec #2426). Amends decision bullet 4 of ADR 0219.

The owner makes every video either by putting our overlay on a video they upload or as a free-style video; nobody renders the Scenario composition any more. Keeping it meant one more render path, its own job shape and a player in the Scenario editor that showed a video the owner never posts.

## Decision

- A Render's subject is one of two kinds: an overlay (an uploaded video with our overlay) or a free-style video. The render job carries the kind as its tag, and the backend and `apps/studio-render` switch on it.
- A Scenario is text the model writes and the owner edits; its video is made as a free-style video. `packages/studio-scenes` has no Scenario composition, and the Scenario editor has no player preview.
- A Scenario Render made before this stays readable in the history when done; one still queued fails with the Scenario render error instead of rendering.

## Consequences

- The backend and `apps/studio-render` deploy together: an older service does not read the tagged job.
- The rest of ADR 0219 holds.
