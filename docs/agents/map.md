# Repo map for agents

The short map. `README.md` is for people; grep it for one section when you need it.

| Path                     | Role                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `apps/mobile`            | The Expo app; it bundles the AppConfig's `defaultEdition`.                                |
| `apps/widget`            | The SwiftUI home-screen widget.                                                           |
| `apps/widget-tests`      | `swift test` for the widget's Foundation-only logic.                                      |
| `apps/backend`           | The API: HTTP shell, adapters, composition root.                                          |
| `apps/site`              | The Astro site on Pages: the landing and the legal pages.                                 |
| `apps/admin`             | The owner admin: Vite app the backend serves built at `/admin`.                           |
| `apps/video`             | Remotion videos for posts and the site.                                                   |
| `packages/core`          | Pure TypeScript domain logic, no React or React Native.                                   |
| `packages/ui`            | Screens, components, design tokens, the Mascot.                                           |
| `packages/contracts`     | Zod schemas: Entries, Edition config, Language Pack.                                      |
| `packages/server-core`   | Backend rules and ports, no HTTP, SQL or language.                                        |
| `packages/content-rules` | Content rules as pure functions, shared by build, CLI and backend.                        |
| `packages/language-pack` | Builds and reads the SQLite Language Pack.                                                |
| `packages/config`        | Shared lint, Prettier and TypeScript config; token and switch lint.                       |
| `editions/<edition>`     | Config, strings, tokens, Decor, seed snapshot, assets, legal pages.                       |
| `tools/sourcing`         | Drafts Entries for review (`pnpm source:*`).                                              |
| `tools/content`          | Writes Entries through the write API, checks them (`pnpm content`).                       |
| `scripts/content-wave`   | The content wave launcher and two page helpers.                                           |
| Studio                   | `apps/studio`, `apps/studio-render`, `packages/studio-scenes`: deprecated, see CLAUDE.md. |
| `docs/adr/`              | Decisions; `pnpm -s adr:index` prints one line per ADR.                                   |
| `docs/agents/`           | This map, brief, waves, content waves, test states, domain, issues.                       |
| `docs/office/`           | The Office: roles, goals, the standup.                                                    |
| `docs/design/`           | The design boards (`docs/design/README.md`).                                              |
| `docs/deploy.md`         | Railway services, env variables, deploying.                                               |
| `docs/react-native.md`   | Rules for screens, components and hooks.                                                  |
| `docs/property-tests.md` | When and how to write fast-check property tests.                                          |

Truth: `CONTEXT.md` (glossary) and `docs/adr/` override everything. Read both with `grep -n`, never whole.

Commands (repo root): `pnpm lint`, `pnpm typecheck`, `pnpm test:affected`, `pnpm deps`, `pnpm format`; `pnpm test` is the whole suite, for CI only, never local. While working, run one package: `pnpm turbo run lint typecheck test --filter=<pkg> --output-logs=errors-only`; only the packages changed against `origin/main`: `pnpm test:affected`; one folder of Jest tests: `pnpm --filter <pkg> exec jest src/entries`, and in `apps/mobile` the files changed since the last commit: `pnpm --filter @slovo/mobile exec jest --onlyChanged`. Turbo keeps each package's result and replays it until the package's files or its dependencies change. CI runs lint, typecheck, deps, the Contract and the Language Pack whole, and the test parts the change can affect (all of them on `main`).

Content commands (repo root, each with `--edition <id>`): `pnpm source:words`, `pnpm source:idioms`, `pnpm source:corrections`, `pnpm source:synonyms` draft Entries from goroh, the СУМ-11 dump, Грінченко, ГРАК, PluG and Номис 1864 (`tools/sourcing/README.md`) into `tools/sourcing/review/<kind>/`; `pnpm source:lemmas` picks candidate Lemmas; new Words come from the Word conveyor `pnpm content conveyor words` ([content-wave.md](content-wave.md)); `pnpm content have` and `pnpm content counts` print the API's content snapshot and content report, `pnpm content add|edit|retire|flag` write through the content write API with the Агент token (`SLOVO_AGENT_TOKEN`, `SLOVO_API_URL`), `pnpm content verify` checks every quote of drafts against its source page (the Deployment's hourly quote check covers the records), `pnpm content check <kind> <drafts>` runs the shared content rules locally. A content wave runs by [content-wave.md](content-wave.md) with `scripts/content-wave/launch.sh`.

Token budget: `.claude/hooks/token-budget.mjs` caps the context, blocks forks of a long context and whole-file dumps, here and in the cloud. At the hard limit, hand off; never `/compact`.
