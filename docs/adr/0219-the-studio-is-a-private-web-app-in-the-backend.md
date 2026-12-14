---
summary: Студія Рупора is the private web app `apps/studio`, served built by the backend on its own host (STUDIO_HOST) behind the owner's password with its API under `/api`, never indexed; videos (overlay or free-style) are rendered by the stateless `apps/studio-render` service with `packages/studio-scenes`, or in the owner's browser; its data lives in the backend's Postgres in `studio_*` tables. Amended by 0221: a Render is an overlay or a free-style video, no Scenario composition; amended by 0223: `packages/studio-scenes` owns the one video look in its `edition` module and `apps/video` draws with it.
---

# The studio is a private web app in the backend

Decision of 2026-11-29, by the owner (spec #2242, ticket #2243).

The owner makes the short videos of the social networks by hand: a Word, a few Scenarios written by the model, a look in a player, a Render, a post. Spec #2242 makes that one tool, Студія Рупора (the Studio). It needs a model key, a Telegram group, file storage and a renderer, none of which belongs in the app or the Owner admin.

## Decision

- The Studio is the Vite app `apps/studio`. The backend serves its build on its own host, `STUDIO_HOST`, only while `STUDIO_PASSWORD_HASH` and `STUDIO_ANTHROPIC_API_KEY` are set (a half-set configuration is refused): the page at every path, its API under `/api`, a `robots.txt` that disallows everything and `noindex` on every answer. It is not part of the Owner admin and has no Account: one owner's password, a session cookie of `STUDIO_SESSION_DAYS` and the `x-studio` header on every write.
- The Studio imports only the contracts (`@slovo/contracts/studio`) and `packages/studio-scenes`, and talks to the backend over HTTP alone, through its `StudioApi` port; `studio-imports-only-contracts-and-scenes` in `.dependency-cruiser.mjs` holds it.
- The backend keeps the Studio's data, Generations, Scenarios, Renders, music, ratings and spend, in its Postgres in `studio_*` tables, and reaches the model, Telegram, R2 and the render service through ports with fakes.
- A Scenario is drawn by one Remotion composition in `packages/studio-scenes`: the Studio's player and browser Render and the render service use the same one. **Amended by ADR 0221:** no Scenario composition; a Render is made from an uploaded video with our overlay or from a free-style video.
- `apps/studio-render` is a separate stateless service: the backend asks it for a Render with `STUDIO_RENDER_SECRET`, it renders and reports back to the backend's callback, and it keeps nothing.

## Consequences

- The Studio ships and deploys with the backend's image; the render service deploys on its own and can be absent, and then the owner renders in the browser.
- No Edition, Feature Switch or reader sees the Studio; none of its code reaches the app.
- The Studio's words are Scenario, Generation and Render; Variant stays the Feature Switch term.

## Considered Options

- **A section of the Owner admin**: rejected. The admin is for admins and runs SLOVO; the Studio needs its own secrets, long uploads and a renderer, and is the owner's alone.
- **A separate backend for the Studio**: rejected. A second server, database and deploy for one person's tool.
- **Rendering inside the backend**: rejected. A Remotion render needs Chromium and minutes of CPU, which would slow the API the readers use.
