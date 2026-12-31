---
summary: Deprecated and postponed since 16.12.2026 (owner), its code kept as it is but left out of the backend's image. Студія Рупора is the private web app `apps/studio`, served built by the backend on its own host (STUDIO_HOST) behind the owner's password with its API under `/api`, never indexed; a Render is an overlay (an uploaded video with our overlay) or a free-style video, no Scenario composition, rendered by the stateless `apps/studio-render` service or in the owner's browser; `packages/studio-scenes` owns the one video look in its `edition` module, read straight from `editions/uk`, and `apps/video` draws with it; the Studio's data lives in the backend's Postgres in `studio_*` tables.
---

# The studio is a private web app in the backend

Decisions of 2026-11-29 (spec #2242, ticket #2243) and 2026-12-04 (#2427, #2429), by the owner. ADRs 0221 (overlay or free-style Render) and 0223 (studio-scenes reads the Edition's look) are merged into this ADR.

The owner makes the short videos of the social networks by hand: a Word, a few Scenarios written by the model, a look in a player, a Render, a post. Spec #2242 makes that one tool, Студія Рупора (the Studio). It needs a model key, a Telegram group, file storage and a renderer, none of which belongs in the app or the Owner admin.

## Decision

- The Studio is the Vite app `apps/studio`. The backend serves its build on its own host, `STUDIO_HOST`, only while `STUDIO_PASSWORD_HASH` and `STUDIO_ANTHROPIC_API_KEY` are set (a half-set configuration is refused): the page at every path, its API under `/api`, a `robots.txt` that disallows everything and `noindex` on every answer. It is not part of the Owner admin and has no Account: one owner's password, a session cookie of `STUDIO_SESSION_DAYS` and the `x-studio` header on every write.
- The Studio imports only the contracts (`@slovo/contracts/studio`) and `packages/studio-scenes`, and talks to the backend over HTTP alone, through its `StudioApi` port; `studio-imports-only-contracts-and-scenes` in `.dependency-cruiser.mjs` holds it.
- The backend keeps the Studio's data, Generations, Scenarios, Renders, music, ratings and spend, in its Postgres in `studio_*` tables, and reaches the model, Telegram, R2 and the render service through ports with fakes.
- A Render's subject is one of two kinds: an overlay (an uploaded video with our overlay) or a free-style video. The render job carries the kind as its tag, and the backend and `apps/studio-render` switch on it, so they deploy together. A Scenario is text the model writes and the owner edits; its video is made as a free-style video. `packages/studio-scenes` has no Scenario composition and the Scenario editor no player preview; an old Scenario Render stays readable in the history when done, and one still queued fails with the Scenario render error.
- `packages/studio-scenes/src/edition/` is the one module of SLOVO's video look: the Theme colours (`THEMES`, `PALETTES`, `RED`), Рупор (`Rupor`, `ruporShapes`), the faces (`FAMILIES`, `FONT_FILES`, `Fonts`), the sound set (`SFX`, `SOUNDS`), the safe zone of each size (`layout`, kept by free-style videos too), text widths (`textWidth`) and the easings. It reads the UA Edition directly (`tokens.json`, `decor/decor.json`, `assets/fonts/*.ttf`), with no copy in the package; `.dependency-cruiser.mjs` allows this module alone, and only those files. `apps/video` takes the look from `@slovo/studio-scenes`.
- `apps/studio-render` is a separate stateless service: the backend asks it for a Render with `STUDIO_RENDER_SECRET`, it renders and reports back to the backend's callback, and it keeps nothing.

- While the Studio is postponed, the backend's image leaves its page out (owner, 31.12.2026): `Dockerfile` neither builds `apps/studio` nor bakes the free-style runtime's build. Bringing the Studio back means three steps in `Dockerfile`: run `src/studio/freestyle/runtime-build-command.ts` in the `install` stage, build `@slovo/studio` in a stage of its own like `admin`, and copy its `dist` to `apps/studio/dist`. Then set `STUDIO_ENABLED=true`.

## Consequences

- Once restored to the image, the Studio ships and deploys with it; the render service deploys on its own and can be absent, and then the owner renders in the browser.
- No Edition, Feature Switch or reader sees the Studio; none of its code reaches the app.
- The Studio's words are Scenario, Generation and Render; Variant stays the Feature Switch term.

## Considered Options

- **A section of the Owner admin**: rejected. The admin is for admins and runs SLOVO; the Studio needs its own secrets, long uploads and a renderer, and is the owner's alone.
- **A separate backend for the Studio**: rejected. A second server, database and deploy for one person's tool.
- **Rendering inside the backend**: rejected. A Remotion render needs Chromium and minutes of CPU, which would slow the API the readers use.
