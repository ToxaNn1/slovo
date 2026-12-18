# Content waves

How the coordinator runs a content wave: new Entries from the sourcing tool (rewritten in the Edition's own words, ADR 0146), landing in Postgres through the content write API with the Агент token, without a version bump or a PR (ADR 0090, 0095). A wave is a CLI run per implementer: its batch is held in the Черга контенту, its writes Drafts that reach readers only once the owner publishes them (ADR 0220). A content wave is a spec wave ([waves.md](waves.md)) whose tickets are batches of Entries; what this page does not say, `waves.md` says.

## Words: the conveyor

New Words come from the Word conveyor on the Mac, not from a wave: `pnpm content conveyor words --edition uk --target <n>` picks, sources, verifies, rewrites and gates the Words in chunks and leaves one held Batch per chunk in the Черга контенту, with no wave branch, implementer session or manual step (tools/content README, «The Word conveyor»). The wave below stays for Idioms, Corrections and Synonym Rows.

- **Start.** `pnpm content conveyor words --edition uk --target 150` (`--chunk`, `--pos`, `--rarity` and `--rounds` as `source:lemmas` and the gate take them). It reads the Агент token and the backend URL from `~/projects/SLOVO/.env`. One conveyor runs per machine.
- **Stop.** Ctrl-C: the current stage finishes and the state is written. The run stops by itself on `UNAUTHORIZED`, on goroh failing for more than half of a chunk, or at the subscription's limit, and prints why.
- **Several machines.** One conveyor runs per machine, and a machine leaves out only its own runs' picks; the snapshot holds live Words, not held Drafts. So parallel waves (the Mac and cloud sessions) each get their own letters with `--letters` and an `--exclude` file of the Lemmas held but not yet published, and resume with the same flags.
- **Resume.** The same command: the last run that has not ended goes on from where each chunk stopped, and nothing is fetched, rewritten or added twice. Its folder, `tools/sourcing/review/conveyor/<run>/`, keeps every dropped Lemma with its reason.
- **Metrics.** Each chunk prints `chunk <k>: <picked> → <ready> ready → <held> held, <requests> req, <tokens> tok, <minutes> min`; the run's folder keeps `metrics.json`, and each finished run adds a row to `tools/sourcing/review/conveyor/history.tsv` (tools/content README, «Metrics»).
- **After.** The owner reads and publishes each `conveyor <run> chunk <k>` Batch in the Черга контенту.

## Plan

- **Kinds.** Idioms (`pnpm source:idioms`), Corrections (`pnpm source:corrections`) and Synonym Rows (`pnpm source:synonyms`). Tips, Word Histories, Literary Uses and place-name Idioms have no sourcing command: an agent quotes them from a cited source and `pnpm content verify --book` checks a Tip against its book.
- **Where the Edition is short.** `pnpm content counts --edition uk` shows Words per Category and rarity and Corrections per Category against the content targets, each gap marked. `pnpm content have --edition uk [--kind <kind>]` lists what the Edition already has; a list line whose text is there is wasted.
- **Word lists come from `pnpm source:lemmas`** (the sourcing README; the conveyor runs its pick itself), never from an agent's memory: it picks Lemmas from an open headword list by part of speech and rarity, leaves out the Edition's Words, earlier lists (`--exclude`) and, by default, every Lemma with no СУМ-11 article (so it costs no goroh request; `--no-sum-registry` keeps them, e.g. for a `--from hrinchenko` list meant for Грінченко drafts), and writes `<lemma> ? <rarity>` lines; the coordinator splits them per implementer (`--letters`, or one run per list with `--exclude` of the others).
- **Lists.** One list per implementer, in the format its command reads (the sourcing README): a Lemma list `<lemma> <category> <rarity>` for Words, whose Category may stay `?`: assign it after sourcing, only to the ready drafts (flagged `category-unassigned`, which `content check` refuses until `categoryId` is set), `<lemma> [idiom|proverb]` for Idioms, `<non-standard form> <correction type> <category id>` for Corrections, `<dominant>[:<sense>]` for Synonym Rows. Leave out Categories that require a Word History (`source:words` refuses them) and dialect Words (no source gives their Region). Write about a third more lines than the count: some drafts end incomplete.
- **Sourcing on the Mac.** The coordinator runs the sourcing command for every list on the Mac, where the page cache `~/.cache/slovo-sourcing` is shared by every run, so no cloud session fetches the dictionary pages again. It assigns each `category-unassigned` draft its Category (by hand, or with `pnpm content rewrite <drafts> --edition uk`, the model step on the subscription that assigns it and rewrites the text, the tools/content README), reads the yield and requests per ready draft from the report's «Run metrics», and copies each list's ready drafts (`drafts/`, never `incomplete/`) to `scripts/content-wave/drafts/<implementer>/` on the wave branch and pushes it.
- **Size.** About 15 Entries per implementer, one kind each.

## Branches

- The wave branch `content/<issue>-wave`, cut from `origin/main` and pushed, carries the lists in `scripts/content-wave/lists/` and the drafts in `scripts/content-wave/drafts/`; it is never merged.
- One implementer branch per plan line, `content/<issue>-<kind>[-<letter>]`, cut from the wave branch by the implementer; it carries only the report commit.

## Launcher

`scripts/content-wave/launch.sh [--dry-run] <plan file>` starts the wave. The plan file, with `#` comments:

```text
wave content/1107-wave 90
content/1107-words-a    words        scripts/content-wave/drafts/words-a    15
content/1107-idioms     idioms       scripts/content-wave/drafts/idioms     10
```

The first line names the wave branch and the minutes each implementer has before its waiter gives up. Each further line is one implementer: branch, kind (`words`, `idioms`, `corrections` or `synonyms`), drafts folder from the repository root, count.

- `--dry-run` prints, per implementer, the filled brief, the cloud start command and the waiter, and starts nothing. Read it before every real run; its test is `tools/content/src/content-wave.test.ts`.
- A real run checks that every drafts folder is on `origin/<wave branch>`, writes each brief to `<temp>/slovo-wave-<wave>/<branch>.brief`, starts each session as `waves.md` prescribes (`script -q <log> claude --cloud "<brief>"`; the log holds the session URL), then starts one waiter per implementer and prints a line as each ends. Run it in one background Bash: its exit is the notification. It exits 1 unless every implementer is `DONE`.
- The brief template per kind lives in the launcher, so the dry run is the template: the same lines for every kind, with the drafts folder and the `pnpm content add` kind (`word`, `idiom`, `correction`, `synonymRow`); a Words brief adds `forms` and `games`.
- One waiter per implementer: it fetches the branch into its own ref `refs/wave/<branch>` with `--no-write-fetch-head`, reads the last commit subject and ends on `chore: DONE`, `FAILED` or `STUCK`, or prints `STALE <branch>` at the deadline. For a single relaunched implementer, run the launcher with a one-line plan.

## Implementer

What the brief points at; the brief itself carries the grant, the branch and the steps.

- No sourcing: the drafts are on the wave branch, sourced on the Mac. Keep at most the count and rewrite each in the Edition's own words. A draft that carries a flag such as `cross-reference`, `region-missing`, `missing-data` or `stress-unresolved` is not taken; say how many in the report.
- Before `add`, `pnpm content verify tools/sourcing/review/<kind>/drafts --edition uk` must print no `miss`, `llm` or `fetch-failed`: a name that is a file or folder is read as drafts, each verified as the Entry its id prefix names, and drafts alone need no snapshot; `pnpm content check <kind> <drafts> --edition uk` runs the shared content rules locally and sends nothing.
- For Words, `pnpm content forms <drafts> --edition uk` suggests each verb's `aspect` and marks plural-only nouns (gender `plural-only`): set what it says, confirm a disagreement by the Definition and check a doubtful one on goroh.pp.ua before `add`.
- For Words, `pnpm content games <drafts> --edition uk` prints, per draft, the three Lemmas «Вгадай слово» offers beside it and the three other Definitions of «Значення слова», by the Core's own Distractor order against the live Words (`--snapshot <file>` or the backend's). An option with the wrong ending, a give-away or a silly answer means a wrong form field, a missing synonym or a Definition unlike the collection's (a full phrase of 35–80 characters without the Lemma): fix the draft before `add`. `НЕ ПИТАЄТЬСЯ` means «Значення слова» cannot ask it.
- Right before `add`, `pnpm content have --edition uk --kind <kind>` lists the live Entries: a draft whose Lemma is live there with the same sense is dropped and reported «вже є: <id>», a homonym may be added and is named in the report. The sourcing check reads the snapshot of sourcing time, so this is what keeps a rerun over a session that already wrote its Entries from writing them twice.
- `pnpm content add <kind> <drafts> --edition uk` writes the drafts through the write API in one held batch, with `SLOVO_AGENT_TOKEN` and `SLOVO_API_URL` from the cloud environment, and prints each id and record version as held, or the rule that refused it; `--description <text>` names the batch on its card in the Черга контенту.
- A Word's Definitions and Word History are written in the Edition's own words from the draft, Examples by public-domain authors plus one own sentence, `sources` «Власна лексикографічна редакція» (ADR 0146); the other kinds follow their rules in ADR 0146; no article goroh marks «Велика мовна модель». The CLI never writes the Edition folder; no content commit, no version bump, no PR.
- Pages only through the sourcing tool, which keeps one request per host every two seconds through the shared cache. For a page by hand, the helpers: `scripts/content-wave/fetch-article.mjs <url> [filter] [skip]` prints an article's text, at most 2 KB, with language-model blocks hidden; `scripts/content-wave/fetch-osvita.mjs <book url> <last page> <out.txt>` writes an osvita book one paragraph per line with its page, the file `verify --book` reads.
- Context: at most 10 mapping lookups (`grep -n`, `sed -n`), every output through `tail -20`, never print the Content snapshot whole; commit and push after each step; at ~200k end with `STUCK`.
- Finish: one empty commit `chore: DONE <branch>` (or `FAILED` / `STUCK`) whose body is the report in Ukrainian, at most 25 lines: Entries added (the lines `add` printed), refused, dropped and why, problems. The owner's identity; no `Co-Authored-By`, no AI attribution.

## After the wave

The coordinator only launches the implementers and reads their reports: nothing is merged, recorded or opened as a PR. Once every batch of the wave is published or returned, the coordinator deletes the wave branch and the implementer branches on origin (`git push origin --delete <branch>…`): they carry dictionary text that is not ours to keep. Each run's batch waits held in the Черга контенту, where the owner publishes the ticked Drafts and returns the rest; a returned Draft is redone in a new run. `FAILED`, `STUCK` or `STALE`: relaunch from the report on the same branch with a one-line plan, or drop the line; a draft `add` refused is fixed and added again in a new run.

## Lessons of the 06.11 wave

- **Politeness.** goroh is one small site that every implementer reads at once; the sourcing tool's client (one request per host every two seconds, back-off) and its shared cache are the only way to its pages, never `curl` loops.
- **Context budget.** A printed Content snapshot or a whole page costs every later step; the brief's context line keeps implementers to `grep`, `sed -n` and `tail`.
- **Cross-references.** Definitions such as «Зменш. до…», «Див.…», «Те саме, що…» explain nothing on an Entry card; `source:words` flags them `cross-reference`.
- **Dialect Words.** A dialect Word without a Region is refused by the build. `source:words` sets the Region from the Грінченко and ЕСУМ sigla (`region-sourced`, to check) and flags the rest `region-missing`; lists no longer leave dialect Words out. Before a wave, the coordinator shows the owner the sourced Regions on one page (Word, Region, sigla) and drops what he refuses.
- **No shared `FETCH_HEAD`.** Parallel waiters fetching into one `FETCH_HEAD` read each other's branch; each waiter now has its own ref.
- **`${b}`.** `$b:refs` in a waiter ate part of the branch name; branch variables are always braced.
- **Paths through symlinks.** On macOS the temp folder `/var` is `/private/var`; compare paths after `realpath` / `pwd -P`, as `verify` and the launcher do.
