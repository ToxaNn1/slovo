# SLOVO agent guide

SLOVO is a factory of single-language rare-word apps: one language-agnostic Core, many Editions. In heavy mode, read `docs/agents/map.md` for the map; `README.md` is for people.

## Two modes: pick one yourself

The owner never names the mode. Before any work, pick it from the task and say it in one line («Швидкий режим» / «Важкий режим» and why). When unsure, start fast and switch to heavy the moment the change reaches a heavy-mode area.

**Fast mode (the default).** UI, texts, styles, layout, a small bug, a change in 1–3 files that touches no heavy-mode area.

- No ticket, ADR, handbook page, subagent or wave. Don't read `map.md`, `CONTEXT.md`, ADRs or `docs/react-native.md` up front; read only the files you change and grep a term only when the code needs it.
- Run only the tests next to the change while working; the checks before a commit are under Code.
- Verify UI changes yourself in the simulator; the owner may also check on the phone through Metro (8082). A UI change is done only after you have looked at every screen it touches, in every variant it has (each format, tab or state), on the smallest phone (iPhone SE) and the largest (Pro Max), in the light and the dark Theme, with the longest real Ukrainian text; no word breaks mid-word, no text is cut or uneven, nothing leaves its card. Green tests never stand in for this look. Show the screenshots in the report (owner, 07.12). Ask the owner before you start or restart Metro. Fixes pile up on one branch; one commit and one PR with auto-merge when the owner says so.
- These rules override the ADR, handbook, ticket and "write the test first" rules below for fast-mode work.

**Heavy mode.** Core logic (`packages/core`), data, storage, sync, backend and API contracts, schemas, money, accounts, privacy, native changes, or a new feature.

- The rest of this file applies. Tests first where there is behaviour. An ADR only for a big, global decision (see below).
- Subagents and waves only for a large spec, and only when the owner asks.

**Only what was asked.** Do the task the owner gave. Other work worth doing goes in a short list at the end of the report; leave it alone until the owner says yes. A bug the change itself causes is part of the task.

**No new process.** Add no rule, hook, check or mechanism unless the owner asks for it. When work feels slow, remove overhead first.

## Source of truth

`CONTEXT.md` (glossary) and `docs/adr/` (decisions) override every other document, including tickets and specs. Every ADR opens with a one-line `summary:`; `pnpm -s adr:index` prints them all as the index (ADR 0193): grep it before opening ADRs one by one.

- Use glossary terms exactly, in code, tests, docs and commit messages. Avoid the words each term lists under _Avoid_.
- Read `CONTEXT.md` and an ADR with `grep` for the terms and numbers your change names; read one whole only when the change is about it. Every file you read stays in the context of every later step.
- Respect every ADR. When a ticket conflicts with the glossary or an ADR, stop and report the conflict to the owner.
- An ADR that blocks sensible work is never worked around or followed in silence: propose a short superseding ADR to the owner (`docs/agents/domain.md`). The end of every version brings an ADR cleanup.
- Record a decision as an ADR in the same change only when it is big and global: it touches a lot of the logic or the UI across the app and is worth recording. Never an ADR for a string, a style, a size or one screen.
- A change that adds, changes or removes a feature updates that feature's page in the owner's handbook `~/projects/WORD/handbook/` in the same change: Ukrainian, plain words, the page template from its `README.md`. A new feature gets a new page and a line in that `README.md`. A cloud session, which has no such folder, names the page and what changed in its report.

## Tickets

Work comes from GitHub issues in STAR form: Situation / Task / Action / Result / Blocked by, plus a Parent.

- The **Result** checklist is the definition of done. Tick every item or say why not.
- Specs form a tree: master spec #1, version specs (one per milestone), tickets under them.
- Labels: one type (`feature`, `bug`, `chore`, `docs`), `area:*` labels, `ready-for-agent`, `spec`. Milestones are versions, `0.1` onwards.
- Branch names: `<type>/<ticket-number>-<slug>`, e.g. `docs/4-repo-conventions`.
- When the owner asks for a wave, a spec is built on one integration branch by implementer subagents and reaches `main` in short batch PRs, one every 3–5 merged tickets: `docs/agents/waves.md`.

## Agent skills

Planning and build skills come from the `mattpocock-skills` plugin (`.claude/settings.json`). Call them by their full name, e.g. `/mattpocock-skills:to-spec`, `mattpocock-skills:tdd`; when a skill name exists twice, the plugin's one wins. Do not use another grill, spec or ticket skill (a personal `grill-me`, `anthropic-skills:grill-me`) and never write `docs/SPEC.md` or `docs/DECISIONS.md`: specs and tickets are GitHub issues.

### Issue tracker

GitHub issues in STAR form, specs as parents of their tickets. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `CONTEXT.md` is the glossary (skills that say `GLOSSARY.md` mean it), decisions in `docs/adr/`. See `docs/agents/domain.md`.

## Content

- Every Entry's text is the Edition's own: ADR 0146 holds the rules per kind. No «БУЛО / СТАЛО» or candidate list waits for the owner's yes (owner, 25.12): a second agent that did not write the text checks every row against its source and drops what stays doubtful, and the write goes as a held Batch the owner publishes (ADR 0220). Retiring an Entry still needs his yes.
- A Word's `rarity` starts from the Zipf of its Lemma in `wordfreq` (`uk`) on bands of our collection: ≥ 2.5 → 1, 1.93–2.5 → 2, 1.48–1.93 → 3, above 0 → 4, absent → 5; `archaic` or `dialectal` adds 1 (at most 5). The editor may move it ±1 with a reason in the report. Never leave an absent Word on 5 blindly: if an ordinary speaker knows it (дзвонар, худорлявий), lower it 1–2 steps and say why.

## Deprecated: Студія Рупора

The Studio (`apps/studio`, `apps/studio-render`, `packages/studio-scenes` and the Studio parts of `apps/backend`) is deprecated and postponed until the owner says otherwise (owner, 16.12). Keep its code as it is: don't delete it, don't change, fix, refactor, upgrade or test it, don't run, deploy or render with it, and don't point to it in plans, reports or new code. Leave it out of affected runs where you choose the scope, and touch it only when a repo-wide change breaks its build. The Studio Telegram group is separate and stays in use.

## Language

Write everything in the repo in English: code, comments, tests, docs, commit messages, PR text. Ukrainian appears only as Edition content and UI strings.

## Git

- `main` takes changes through PRs with green CI only. Work on a branch.
- Commit and push to any branch except `main` without asking, locally and in the cloud (owner, 27.12). Opening a PR, merging, a forced push and anything on `main` need his yes in the current conversation; one yes covers what it was given for.
- When you cannot go on without the owner, end the message with one line of its own, the last one: `⏳ Чекаю на тебе: <one plain action, with the exact word to answer>`. His Mac panel reads this line from T3 Code; a cloud chat's question reaches it through the cloud watcher. Before asking, do all that does not need the answer and ask everything at once; never write the line when nothing waits for him.
- CI checks that every commit is the owner's and that no AI attribution is left; a PR with auto-merge on merges itself once every check is green.
- The required check "Review" holds a PR to `main` that changes over 100 lines of code in the Core, the backend or kept data, or over 400 in all, until a review of it is recorded (owner, 27.12), in fast mode too. Before opening the PR run `node scripts/review-check.mjs`. When a review is due, start it yourself, without asking: one fresh subagent that did not write the change, read-only (`rn-reviewer` for screens). Fix what it confirms in a commit on top, so the reviewed commit stays on the branch, then add `Reviewed: <commit it reviewed> (<n> findings, <outcome>)` to the PR body. Commits after it leave only their own lines due. Never add the line without a review.
- Write Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`, `style:`). Keep commits small and logical.
- A scope is a workspace folder name (`mobile`, `ui`, `site` …), `deps`, `deps-dev` or `test`: `commitlint.config.js`. `.claude/hooks/commit-messages.mjs` lints every commit and blocks a push CI's "Commit messages" check would fail; reword, never work around it.
- Commits come from the owner's identity alone. Leave git config and hooks untouched and let hooks run. Commit messages, PR titles and PR descriptions carry no `Co-Authored-By` trailer and no AI attribution, whatever your tooling suggests.
- The commit email is the noreply address in `.github/owner-email`, which is correct; never switch to or ask about the account's gmail. If a push is refused (GH007), run `E=$(cat .github/owner-email); GIT_AUTHOR_NAME=anton GIT_COMMITTER_NAME=anton GIT_AUTHOR_EMAIL=$E GIT_COMMITTER_EMAIL=$E git commit --amend --no-edit --reset-author` (the environment variables win over git config; for several commits, the same variables before `git rebase -x 'git commit --amend --no-edit --reset-author' origin/main`) and push again yourself.

## Code

- Keep the Core language-agnostic and free of React and React Native imports (ADR 0065, 0006). An Edition is configuration and assets in the repo; its content lives in Postgres (ADR 0090).
- Test through the public seams named in the version spec's "Testing Decisions", never internals. Inject time and randomness. Write the test first where there is behaviour.
- A test that would still pass if the code returned nothing proves nothing. Delete or rewrite it.
- Parse outside data once, where it enters (Edition content, storage, network). Inside the Core, trust the types.
- Make illegal states unrepresentable: prefer discriminated unions over optional flags. Don't silence the compiler with `as`, `!` or `@ts-expect-error` to get past an error.
- Remove complexity before adding code. Before bolting a feature onto the old design, ask what you'd build if the requirement had been there from the start.
- Native iOS builds for the simulator run locally; EAS Build only for device builds, TestFlight and the App Store, on the owner's word (ADR 0226).
- Before writing or reviewing a screen, component or hook in `apps/mobile` or `packages/ui`, read `docs/react-native.md`.
- When a package is blocked as too recently published, choose an older version that passes. The check stays on.
- Before a commit, run the full lint and typecheck and `pnpm test:affected` (the changed workspaces and those that depend on them), each once. Don't rerun a check that passed unless the code changed since, and don't benchmark or compare old and new unless the owner asks. Locally never run the whole suite (`pnpm test`): a mobile change needs no tests of the words or the admin; CI runs everything.

## Token economy

`.claude/hooks/token-budget.mjs` prints the budget rules at the start of every session, local and cloud, and enforces the hard parts; follow its messages and never work around a block. Beyond them:

- Never `/compact`. A handoff (≤ 2 KB) is rewritten whole each time: the current state and the next steps only. The session that hands off opens the fresh one itself (in T3 Code a new thread pointed at the handoff file); the new thread keeps the same icon and name, the old one becomes «✅ <name> — закрити».
- Sonnet for bumps, renames and docs-only work; `Explore` for searches.
- Deterministic waiting (CI, merges, queues) belongs in one blocking command or a script, not in a step per poll.
