# CI speed audit — 2026-11-29

Read-only. Data: every workflow run created 2026-11-15 → 2026-11-29 (14 days, 1,154 runs,
1,120 with job details via the Actions API), the JUnit reports of main run 46173266994,
and the Lint and Backend logs of that run. "min/day" is runner minutes rounded up per job
(how GitHub meters), averaged over 14 days. Activity is bursty (3 runs on 11-24, 232 on 11-28).

The repository is public, so standard runner minutes cost nothing. What the minutes buy
back is wall-clock to green, queue slots (a Free account runs 20 jobs at once and one CI run
alone starts 19 jobs plus 2 from Commit messages) and the merge-to-deploy time on main.

## 1. Where the minutes go

| Workflow [event]          | runs/day | median wall | p90 wall | min/run |    min/day |
| ------------------------- | -------: | ----------: | -------: | ------: | ---------: |
| CI [pull_request]         |     24.4 |       3.9 m |    5.0 m |      38 |        843 |
| CI [push main]            |     14.9 |       9.0 m |   11.7 m |      46 |        588 |
| Commit messages [PR]      |     29.2 |       0.6 m |    0.9 m |       2 |         58 |
| Mutation testing [weekly] |      0.1 |       270 m |    270 m |     271 |         32 |
| Pages [push + nightly]    |     10.0 |       1.3 m |    5.3 m |     2–4 |         34 |
| Housekeeping, OTA         |      1.3 |           — |        — |       — |          3 |
| **Total**                 |          |             |          |         | **~1,560** |

Outcomes: CI PR 268 ok / 50 failed / 24 cancelled; CI main 172 / 5 / 32 cancelled (a newer
push replaces a pending one in the `ci-main` group).

Heaviest jobs (median s, p90 s, min/day; PR + main):

| Job                                      |     med |     p90 | min/day | note                                                              |
| ---------------------------------------- | ------: | ------: | ------: | ----------------------------------------------------------------- |
| Lint                                     | 193–198 | 238–246 |     137 | `turbo run lint`: 20 tasks, **0 cached**, 2m11s; Prettier 19 s    |
| Backend                                  | 187–205 | 242–258 |     126 | Vitest 216 s for 74 files; 5 `^typecheck` deps first (~25 s)      |
| Test app 1–3/3 (Jest)                    | 114–132 | 140–156 |     266 | has a Jest transform cache                                        |
| Test UI 1–3/3 (Vitest + Jest)            | 120–133 | 145–152 |     268 | **no** Jest transform cache; Vitest part has 12–31 tests          |
| Test other packages                      | 107–123 | 141–149 |      82 |                                                                   |
| Typecheck and package boundaries         |      93 |     110 |      73 |                                                                   |
| Test Core                                |   73–81 |   93–95 |      66 |                                                                   |
| Deploy to Railway (main)                 |     315 |     470 |      69 | `railway up` ×3–4 serial 254 s; `sleep 150` before snapshot check |
| Container image                          |      56 |      66 |      47 | `docker build` 35 s, no layer cache                               |
| Secret scanning / Changed parts / checks |    3–11 |    4–14 |     111 | three 1-minute jobs per run                                       |

Fixed cost per job: `./.github/actions/setup` median 21 s (pnpm self-installer ~5 s,
setup-node + store restore ~3.5 s, `pnpm install` ~6 s), checkout ~4.5 s. Across all CI jobs
that is **186 unrounded min/day** in setup alone (17 % of runner time).

Queue: median 2 s everywhere, but p90 43–58 s for the PR test matrix jobs — the 21-job burst
of one PR exceeds the 20-job limit.

Affected-parts detection (93 merged PRs): 11 docs-only, 48 affected-only, 34 run every part
because a file outside `apps|packages|tools` changed — `editions/uk` (12), `.claude/hooks` (6),
`pnpm-lock.yaml` (4), `package.json` (3), `scripts/content-wave` (2). Of PR test jobs,
17–46 % per part were pass-through (62 jobs/day that start a runner to print one line).

Slowest suites (JUnit `time`, summed across workers): UI Jest — EntryCard 34.8 s (79 tests),
An onboarding step 34.1 s (26), GameRound 33.1 s (79), the Entry card reveal 29.4 s (10 tests,
~3 s each), SwipeMarks 26.3 s, Entry card tab bar 24.2 s; other packages — content-editor
23.6 s, verify 17.6 s; app — the Game screen 17.7 s, the Profile 15.1 s. Backend files:
operations 55.7 s, content-cli 45.5 s, sync-limits 35.9 s, content-writes 33.4 s.
Shard balance in app Jest is uneven: 3/3 sums 207 s of tests vs 118 s for 2/3.

## 2. Ideas, ranked by estimated min/day saved

|   # | Idea                                                      |  Est. min/day | Risk     | Effort |
| --: | --------------------------------------------------------- | ------------: | -------- | ------ |
|   1 | Don't re-test on main what the PR already tested          |       150–300 | med–high | med    |
|   2 | Persist the Turborepo local cache between runs            |       120–160 | med      | low    |
|   3 | Fold the tiny jobs together                               |          ~105 | low      | low    |
|   4 | Build the test matrix from the changed parts              |   ~60 + queue | low      | med    |
|   5 | UI Jest transform cache + one UI Vitest run               |         20–90 | low      | low    |
|   6 | Lint and Typecheck in one turbo invocation                |           ~55 | low      | low    |
|   7 | Parallel `railway up`, poll instead of `sleep 150`        |           ~40 | low–med  | low    |
|   8 | Faster setup (corepack instead of pnpm self-installer)    | ~40 unrounded | low      | low    |
|   9 | Narrow "outside the packages → run all"                   |         30–60 | med      | low    |
|  10 | Docker layer cache for Container image                    | ~16 unrounded | low      | low    |
|  11 | Commit messages: run each job only on the events it needs |           ~10 | low      | low    |
|   — | Shard Backend in two (wall-time only)                     |           −35 | low      | low    |

**1. Skip the main re-test when the tree was already tested.** CI on main reruns every part
(~490 min/day without deploy, history and deploy scope). A PR run tests
`refs/pull/N/merge`; when main hasn't moved since, the merged commit's tree equals that tree.
Change: in `changes`, on push, find the last green PR run whose merge tree equals `HEAD^{tree}`
and mark the parts as passed; otherwise run all. Saving depends on how often merges land on an
unmoved main (bursty auto-merge lowers it). Risk: `ci.yml` promises that every push to main
runs every part and a red main points at its commit (its cited ADR 0086 is retired, so this
is an owner decision, not an ADR conflict); a skew between PR and main runs goes unseen.

**2. Turborepo cache.** Every turbo task is a cache miss (`Remote caching disabled`, no
`.turbo` restore). Add `actions/cache` for `.turbo/cache` (key: run id; restore-keys: branch,
then `main`) in the setup action, or set `--cache-dir`. PR runs read main's cache; main reads
its previous run. Hits Lint (131 s turbo), Typecheck, Backend's dep typecheck, Core, other
packages, site — ~530 min/day of turbo-driven jobs; 25–30 % saved, most of it on main pushes.
Risk: a test that reads an undeclared input goes stale-green; audit `turbo.json` inputs and
`env`, and keep `--force` on a nightly run.

**3. Merge tiny jobs.** (a) site test 57 s + admin build 28 s + app Vitest 44 s → one
"small parts" job (3 rounded minutes → 2, and 2 fewer setups); (b) Secret scanning into Changed
parts (both `fetch-depth: 0`); (c) Commit messages' "PR body footer" (6 s) into "Commit
messages". ≈ 39 + 39 + 29 min/day, 4 fewer jobs per PR, fewer queue waits.

**4. Dynamic matrix.** Emit the matrix from `changes` (`fromJSON`) so unaffected parts don't
start; `checks` accepts `skipped` for `test`/`backend` only when `changes` succeeded. Saves the
62 pass-through jobs/day and their queue slots.

**5. UI Jest.** The cache step is gated on `matrix.part.shard`, so UI shards start cold; give UI
`cacheDirectory` and the same cache step. UI jobs sit at 120–123 s median, just over the 2-minute
rounding line: dropping ~10 s saves a rounded minute per shard (3 × ~30 runs/day). Also run
UI's tiny Vitest suite once instead of starting Vitest in all three shards.

**6. Lint `dependsOn ^typecheck`** redoes the deps' `tsc --build` that the Typecheck job runs.
One job running `turbo run lint typecheck` (plus `deps`, `tsc -p .railway`, Prettier) does tsc
once and saves a setup. Trade-off: that job becomes ~30 s longer than Lint today and is on the
critical path; with idea 2 it shrinks again.

**7. Deploy.** Run `railway up --ci` for the services concurrently (`&` + `wait`, prefixed
logs) — 254 s serial → ~90 s; replace `sleep 150` with polling `/health` until it reports the
new commit. ~2.7 min × 11.6 deploys + 1.5 min × 5 snapshot checks per day; also cuts merge to
production.

**8. Setup.** `corepack enable` (pnpm pinned by `packageManager`) instead of
`pnpm/action-setup`'s self-installer saves ~4–5 s × ~30 jobs × 39 runs. Caching `node_modules`
whole is not worth it: `pnpm install` from a warm store is already ~6 s.

**9. "Run all" triggers.** `editions/uk` content (12 PRs) can affect only language-pack, site,
mobile and backend; `.claude/hooks` and `scripts/content-wave` affect no package. Map those
paths to parts in `scripts/ci-affected-parts.mjs`. Risk: a missed dependency goes untested on
the PR (main still runs all while idea 1 isn't done).

**10. Container image.** `docker/build-push-action` with `cache-from/to: type=gha`; 35 s → ~10 s.
Stays one rounded minute, so mostly wall-time.

**11. Commit messages** runs on `edited` too (29 runs/day vs 24 CI): commits check only on
`opened/synchronize/reopened`, footer check on `edited` too.

**Wall-time only.** Backend `--shard=1/2`/`2/2` (files already get their own database from a
template) cuts ~90 s off Backend, but Lint is just as long, so do it after ideas 2/6. Rebalance
app Jest shards or split the slowest UI suites (EntryCard, onboarding step, GameRound, Entry
card reveal at ~3 s per test) to cut the p90.

## 3. Off the critical path

- **Mutation testing** ran into its 270-minute `timeout` both weeks (16,195 s Stryker). It is
  weekly and incremental, so it is not slowing PRs, but it never finishes a full pass; scope
  `mutate` or split by folder if the score matters.
- **Pages** build p90 299 s (site build 266 s) on 8 pushes/day; its `paths` include
  `pnpm-lock.yaml` and `packages/contracts/**`, which change often. ~10 min/day at most.
- **CI history** (34 s) and **Deploy scope** (11 s) on main are fine.

## 4. Suggested order

2 → 5 → 3 → 7 → 4 → 6 → 8 (no policy change, ~400 min/day together, PR wall ~3.9 → ~3 min),
then 1 and 9 once the owner accepts that main no longer reruns every part. Side finding:
`ci.yml` still cites ADR 0086, which the ADR index lists as removed.
