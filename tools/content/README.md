# Content CLI

A thin client of the content write API (ADR 0090): it writes an Edition's content in the backend's Postgres with an Агент token and never writes the Edition folder. `SLOVO_API_URL` names the backend's `/v1` base, `SLOVO_AGENT_TOKEN` the Агент token (`pnpm --filter @slovo/backend admin agent add <name>`). A run without a token prints the API's `UNAUTHORIZED` answer and exits 1.

Kinds: `word`, `correction`, `idiom`, `synonymRow`, `tip`, `curatedCollection`.

## Write: `add`, `edit`, `retire`, `flag`

```sh
pnpm content add <kind> <array.json | drafts folder> --edition uk
pnpm content edit <kind> <id> <file.json> --edition uk
pnpm content retire <kind> <id> --edition uk
pnpm content retire word <id> --replaced-by <id> --edition uk
pnpm content flag <kind> <id> --reason <text> --edition uk
```

Each run opens one batch; the batch publishes at once and lands «не перевірено» in the Черга контенту. Every written record prints one line, `<id> v<record version> content v<content version> batch <batch id>`, with `needs new Recording` when a Word's text changed. A refusal prints on stderr, one line per rule (`REFUSED <rule> (<field>): <message>`), or `STALE, the current record version is <n>`; any refusal exits 1.

- `add` sends each record of a JSON array, or each `*.json` draft of a folder; the backend issues the ids, so an id in a draft is left out.
- `edit` replaces the record's fields with the file's. The file names the record version it was made from as `recordVersion` (the version a write printed); without it the edit is made from the current one.
- `retire` retires the record at its current version: it stays, marked retired. `--replaced-by <id>`, on a Word only, names the Word that replaces it, so the reader's records move to that Word (ADR 0214). The backend refuses a link unless it names a live Word of the Edition that is not the Word itself; the same command on an already Retired Word gives it a link or changes it, and a retire without the option keeps the link the Word has.
- `flag` changes no content: the reason is an Action log row the Черга контенту lists.

## Check drafts: `check`

```sh
pnpm content check <kind> <array.json | drafts folder> --edition uk
```

Runs the shared content rules (`@slovo/content-rules`) on each record against the Edition's current content snapshot, as a save would be checked, and prints every refusal. It sends nothing.

## Verb aspect and plural-only nouns: `forms`

```sh
pnpm content forms <drafts folder | draft> --edition uk [--cache <dir>]
```

Looks up each verb and noun draft's Lemma in the dict_uk dictionary (downloaded once into the cache) and prints one line per draft to act on: `set aspect "<aspect>"` for a verb without one, `set gender "plural-only"` for a noun the dictionary knows only in the plural, `confirm one` when the draft and the dictionary disagree, and `check by hand on goroh.pp.ua` when the dictionary has no answer or more than one. A last line counts them. It writes nothing: the agent sets the field in the draft, and the content rules refuse a verb without an aspect.

## One verdict per Word draft: `gate`

<!-- #2659 -->

```sh
pnpm content gate tools/sourcing/review/words/drafts --edition uk --sourced
pnpm content gate <rewritten drafts folder> --edition uk [--snapshot <file>] [--cache <dir>] [--out <file>]
```

Runs the deterministic checks of a Words wave on a drafts folder and gives each draft one verdict, `pass`, `fix` or `drop`, with no language model. It writes the verdicts to `gate.json` beside the folder (`--out` names another file) and prints one line per draft that does not pass, `<verdict>\t<file>\t<lemma>\t<reason or first flag>`, then the counts. It exits 0 whatever the verdicts; 1 on a draft that is no JSON, 2 on a missing folder or snapshot.

- `--sourced`, on the drafts as `source:words` wrote them, their Category maybe still `?`: `verify` alone, the quote on the page the first source cites. `miss`, `llm` and a first source without a page are `drop`; `fetch-failed` is `drop` with `retry: true`, to try in a later run. A Definition `source:words` read from the pinned СУМ-11 dump is verified against the dump, as in the conveyor. After the rewrite the source is «Власна лексикографічна редакція», with no page to verify.
- Without it, on rewritten drafts, against the content snapshot (`--snapshot <file>`, else the backend's at `$SLOVO_API_URL`):
  - `have`: a live Word with the draft's Lemma in the same part of speech drops it, «вже є: <id>»; one of another part of speech is a homonym, a `notes` line.
  - `forms`: an unambiguous `set aspect` or `set gender "plural-only"` is written into the draft file and listed in `applied`; `confirm one` and `check by hand` are flags.
  - `check`: each refusal of the content rules is a flag, `check: REFUSED <rule> (<field>): <message>`.
  - `games`: «Значення слова» cannot ask it (`НЕ ПИТАЄТЬСЯ`), «Вгадай слово» has no options, no option ends like the Lemma (a wrong form field), or the primary Definition is not 35–80 characters like the collection's. Each flag ends with the options the reader would see, `; слово: …; значення: …`.

Pages come only through the sourcing tool's polite client and its shared cache, as for `verify`.

`gate.json` (`GateReportSchema` in `src/gate.ts`, read back with `readGateReport`):

```json
{
  "mode": "sourced | rewritten",
  "counts": { "pass": 1, "fix": 1, "drop": 1 },
  "drafts": [
    {
      "file": "w_k3x9qa.json",
      "id": "w_k3x9qa",
      "lemma": "…",
      "verdict": "pass",
      "notes": [],
      "applied": []
    },
    {
      "file": "…",
      "id": "…",
      "lemma": "…",
      "verdict": "fix",
      "flags": ["forms: …", "check: REFUSED …", "games: …"],
      "notes": [],
      "applied": ["set aspect \"imperfective\""]
    },
    {
      "file": "…",
      "id": "…",
      "lemma": "…",
      "verdict": "drop",
      "reason": "вже є: w_m2p7rd",
      "retry": false,
      "notes": [],
      "applied": []
    }
  ]
}
```

One entry per draft, in file order: `flags` only on `fix`, `reason` and `retry` only on `drop`.

<!-- /#2659 -->

## The model step: `rewrite`

<!-- #2660 -->

```sh
pnpm content rewrite <drafts folder> --edition uk [--gate <gate.json>] [--writer <model>]
```

The only stage of the Word conveyor that asks a language model, on ready Word drafts only. It runs on the subscription through the lean `claude -p` of `subscriptionModel` (`src/backends.ts`: no tools, MCP, settings or CLAUDE.md, run from the temp dir), with the writer model unless `--writer` names another. Each draft it changes is written back in place.

- **Pass 1, the rewrite.** Without `--gate`, every draft not yet in the Edition's own words (its `sources` other than «Власна лексикографічна редакція»); with a sourced `gate.json`, only the drafts it passed. The model gets the draft and the Edition's Categories with their one-line descriptions, without those in `categoriesRequiringHistory`, and answers `categoryId` (`none` drops the draft), the Definitions (a full phrase of 35–80 characters without the Lemma), the indexes of the Examples by public-domain authors to keep as quoted, one own Example and the etymology (`null` leaves it out). A Category the list already gave is kept. `sources` becomes «Власна лексикографічна редакція».
- **Pass 2+, the fix.** With a rewritten `gate.json`, only its `fix` drafts: the model gets the draft and the gate's flags, with the options the games showed, and answers `{"changes": {…}}`. A change may touch only the fields the flags name: a content rule's field, the aspect or gender `forms` doubts, the primary Definition or the form fields the games point at; the text fields for a flag that names none.

Every answer is parsed with its schema and refused if it breaks it, names a Category that is not the Edition's or needs a Word History, keeps an Example with no author, changes an unflagged field, or makes a draft the Word schema refuses; a refused answer or a failed call leaves the draft as it was. The system prompt, the owner's rules for a Word's own text, is the one constant `REWRITER_SYSTEM` in `src/rewrite.ts`.

It prints one line per draft, `<outcome>\t<file>\t<lemma>\ttokens <in> in, <out> out[\t<reason>]` (`rewritten`, `fixed`, `dropped` or `refused`; the tokens as `claude -p` reports them), then the counts and the tokens in all. It exits 0 whatever the outcomes; 1 on a draft that is no JSON, 2 on a missing folder or an unknown Edition.

<!-- /#2660 -->

## The Word conveyor: `conveyor words`

<!-- #2661 -->

```sh
pnpm content conveyor words --edition uk --target <n> [--chunk 25] [--pos noun:55,adj:20,verb:20,adv:5] [--rarity 2:1,3:1,4:1,5:1] [--rounds 2]
```

One local command on the Mac, from candidate Lemmas to held Batches in the Content queue (`src/conveyor.ts`). Per chunk of `--chunk` Lemmas: the pick of `source:lemmas` (its defaults, leaving out every Lemma an earlier conveyor run picked) → the cross-reference pre-filter on the СУМ-11 dump and the model's obvious check on the picked Lemmas, before any request, picking again past the drops until the chunk holds `--chunk` clean candidates (at most 4 rounds, #2674) → `source:words` with the Category `?` → `gate --sourced` → `rewrite` → `gate` → `rewrite` of the `fix` drafts, at most `--rounds` times (a draft still flagged is dropped) → one held Batch, `conveyor <run> chunk <k>`. While the model works on chunk k, chunk k+1 is fetched; only one chunk is fetched at a time, so the shared throttle of the polite client is the only fetch rate.

- **State.** Each run is a folder under `tools/sourcing/review/conveyor/<run>/` (git-ignored): `state.jsonl`, an append-only line per Lemma per stage (picked, dropped with its stage and reason, added with its record id), and one `chunk-<k>/` folder of drafts, `dropped/` drafts and gate reports. A run that has not ended is resumed by the same command: each chunk goes on after the last stage it reached, nothing is fetched (the cache answers), rewritten or added twice; before it adds, a chunk reads its Batch's records, so a crash between an add and its state line writes nothing again.
- **One per machine.** `conveyor.lock` in the shared sourcing cache; a lock whose process is gone is taken over.
- **Metrics** (`src/conveyor-metrics.ts`, #2662). After each chunk the run prints one line, `chunk 3: 25 → 6 ready → 5 held, 68 req, 41k tok, 9 min` (picked → ready drafts of `source:words` → held Words, network requests of `source:words` and `verify`, every model token, the chunk's stage minutes). `<run>/metrics.json`, rewritten after each chunk and each session, holds per chunk and for the run: candidates picked, dropped by the pre-filter and the obvious check, sourced ready / incomplete / failed, requests, cache hits and back-offs, model calls and tokens (input, output, cache read and write) per pass (obvious, rewrite, sense, fix), gate verdicts with their fix flags and drop reasons, fix rounds, drops by stage and reason, held Words and wall time per stage; and for the run the requests by page kind, the sessions' wall time and the rates (yield, requests per ready draft and per held Word, tokens per held Word, fix rounds per draft, held Words per hour). A run that ends adds one row to `tools/sourcing/review/conveyor/history.tsv`, to compare runs. Everything is read back from `state.jsonl`, so a resumed run counts what it made once and what it spent (requests, tokens, time) as spent; the clock is injected.
- **Waves on several machines.** `--letters <letters>` and `--exclude <list file>` (repeatable) go to every pick as in `source:lemmas`: give each machine its own letters and a list of the Lemmas held elsewhere, and resume with the same flags.
- **Stops.** Ctrl-C finishes the current stage and stops (a second Ctrl-C quits at once); `UNAUTHORIZED` from the API, `fetch-failed` on more than half of a chunk, or the subscription's limit stop the run too. Each stop prints why and the command that resumes it.
- **Keys.** `SLOVO_AGENT_TOKEN` and `SLOVO_API_URL` come from the environment, else from `~/projects/SLOVO/.env`. The model step runs on the subscription (`claude -p`, the writer model).

It never writes the Edition folder, makes no branch or commit and publishes nothing: every Word is a Draft of a held Batch the owner publishes (ADR 0220). It exits 0 when the target is held or no candidates are left, 1 when it stopped, 2 on bad input or when another conveyor holds the lock.

<!-- /#2661 -->

## What the Edition has: `have` and `counts`

```sh
pnpm content have --edition uk [--kind <kind>]
pnpm content counts --edition uk
```

`have` prints the live records of the content snapshot, one per line: id, kind and text, tab-separated. `counts` prints the content report: the live Words per Category, rarity and coverage, the Corrections per Category and type, the Idioms per type, and each content target the content falls short of.

## Verify quotes: `verify`

<!-- #1626 -->

```sh
pnpm content verify w_k3x9qa w_m2p7rd --edition uk --snapshot snapshot.json
pnpm content verify tools/sourcing/review/words/drafts --edition uk
pnpm content verify --changed earlier-snapshot.json --edition uk
pnpm content verify t_4hq2zb --book osvita.txt --edition uk
```

Checks that the quoted text of each Entry is on the page its first source cites: a Word's or an Idiom's primary definition, a Correction's explanation, a Synonym Row's meaning, a Tip's explanation. Name Entries by id, or name a file or folder of drafts. Entries named by id or by `--changed` are the records of the content snapshot (ADR 0090): the `--snapshot <file>` named, else the backend's at `$SLOVO_API_URL`; with neither it exits 2 and verifies nothing. Drafts alone need no snapshot. `--changed <earlier snapshot file>` takes every Entry whose quote differs from, or is new to, that earlier snapshot. A goroh page is read block by block as the sourcing tool reads it; any other page is its plain text. Pages come through the sourcing tool's polite client and its cache folder (`--cache` names another), so a page is fetched once across runs. The comparison ignores case, spaces, quotation marks, apostrophes and dashes.

It prints one line per Entry, `<outcome>\t<id>\t<file>[\t<detail>]`, then the count per outcome, such as `158 ok, 2 miss`:

- `ok`: the quote is in a dictionary block of the page.
- `miss`: the page does not hold the quote; the detail is the quote.
- `llm`: only a language model's block of the page holds the quote.
- `fetch-failed`: the page could not be fetched, such as `HTTP 404`.
- `unverified`: the first source has no page.

`--book <file>` checks an Entry without a page against a book as the osvita downloader writes it, one paragraph per line, `<page>\t<text>`: every field the Entry quotes, for a Tip its title, forms, explanation and example, must be in the book, and `ok` prints the page, such as `page 112`. It exits 1 on any `miss`, `llm` or `fetch-failed`, and with `--book` also on any `unverified`; an unknown name exits 2. CI runs `--changed` against the pull request's base whenever a pull request changes Entry files, and prints the lines in the job summary.

<!-- /#1626 -->

## Blind check of own Distractors: `blind-check`

<!-- #2621 -->

```sh
pnpm content blind-check --edition uk --snapshot snapshot.json
pnpm content blind-check c_k3x9qa c_m2p7rd --edition uk
pnpm content blind-check --drafts tools/sourcing/review/corrections/drafts --edition uk
```

Asks a solver model, never the model that wrote the Distractors, whether a Correction's own Distractors give the standard form away. It checks every live Correction with own Distractors of the content snapshot (the `--snapshot <file>`, else the backend's at `$SLOVO_API_URL`), the Corrections named by id, or a file or folder of drafts (`--drafts`). Corrections without own Distractors are skipped. Four tests, each option list shuffled with `--seed` (default 1), so a run repeats:

- a, options only: the four options with no sentence, three shuffles; it gives a hint when the solver picks the standard form 2 times of 3.
- b, gap: the standard sentence with a gap; it gives a hint when the solver picks the standard form with confidence 0.8 or more.
- c, each Distractor alone: the non-standard sentence and one Distractor; a Distractor the solver takes as a right replacement is rejected, with its reason.
- d, full question: the non-standard sentence and the four options; it fails when the solver misses the standard form.

Only c and d decide the verdict. A hint from a or b means the standard form is easy to guess; it stands in the report and fails nothing, as a solver that knows the norm finds the form whatever the Distractors are.

The solver is `--solver` (default `claude-sonnet-5-6`); it must not be `--writer` (default `claude-opus-5-6`), else the command exits 2. `--via subscription` (the default) asks through the Claude subscription, one `claude -p` per question, run lean from the temp dir: no tools, configured MCP servers, slash commands, settings, hooks or `CLAUDE.md` (`--strict-mcp-config --tools "" --disable-slash-commands --setting-sources ""`), so a call costs about 13k input tokens of overhead, not about 57k. Some 12k of the 13k are the tool definitions of Claude in Chrome, a built-in MCP server that `--strict-mcp-config` keeps; later calls read them from the cache. `--via api` asks the API and needs `$ANTHROPIC_API_KEY`, else it exits 2 before it reads anything. It makes 8 calls per Correction, four at a time, and writes `<time>.md` and `<time>.json` to `--out` (default `tools/sourcing/review/blind-check/`, git-ignored): per Correction its verdict (`pass`, `fail` or `error`), the failed tests and each rejected Distractor with the reason. It prints the counts, the tokens and the cost estimate, about $11 for the 330 live Corrections, and exits 1 when any Correction gives an `error`, such as an answer that is not the JSON asked for. It changes no content.

<!-- /#2621 -->

## Write own Distractors: `write-distractors`

<!-- #2625 -->

```sh
pnpm content write-distractors --all --edition uk --snapshot snapshot.json
pnpm content write-distractors c_k3x9qa c_m2p7rd --edition uk --rounds 3
pnpm content write-distractors --all --edition uk --via api --batch 30
```

Writes three own Distractors for each Correction named by id, or for every live one with `--all`, from the content snapshot (the `--snapshot <file>`, else the backend's at `$SLOVO_API_URL`). A `wrongStress` Correction (the server refuses own Distractors on a stress trap) is skipped before any model is asked: one printed line each, `<id>: skipped, <reason>`, neither an error nor a draft; an `anglicism` one gets its own like any other. For each other: the writer (`--writer`, default `claude-opus-5-6`) writes a set with the owner's prompt (`WRITER_SYSTEM` in `src/write-distractors.ts`, with the lessons of the owner's review: no «…» gaps beside a one-word answer, no near-copy of the right answer, no option much shorter than it) and is shown the Correction's old set, which it must not repeat; each option's first letter put in the case the right answer has in the sentence; a set that repeats an option, is the right answer or another standard equivalent, or lacks one of the three types is sent back without asking the solver; otherwise `blind-check`'s four tests run on it (`--solver`, default `claude-sonnet-5-6`, never the writer). A set that fails is rewritten with the verdict (which test gave which Distractor away and why), up to `--rounds` times (default 2). The result is `pass`, `fail` with the last verdict, or `error` (an answer that is not the JSON asked for, a failed call).

The Corrections go in batches of `--batch` (default 20). Each batch writes, to `--out` (default `tools/sourcing/review/write-distractors/<time>/`, git-ignored):

- `batch-NN.json`: the drafts, an array of the Corrections with their new `distractors` (an `error` left out; a `pass` also with the Kyiv day of the run as `distractorsCheckedOn`, ADR 0232), which `blind-check --drafts` reads, and `edit correction` takes one by one after the owner's yes;
- `batch-NN.html`: the БУЛО / СТАЛО page, numbered: the sentence, the right answer, the Distractors before and after with type and «why», the verdict and the cost.

Both files are rewritten after every finished Correction, so a stopped run keeps what it finished. Run it again with the same `--out` to resume: a Correction already in a `batch-NN.json` there is skipped (one printed line, `<id>: skipped, already in batch-NN.json`) and the new batches number on after the old. An `error` is in no drafts file, so a resumed run writes it again.

It prints one line per batch: the verdicts, then the writer's and the solver's tokens and dollars. `--via` works as in `blind-check`; on the subscription the tokens are those `claude -p` reports and the dollars what the API would charge. It exits 1 when any Correction gives an `error`. It never writes to the content database: approved drafts go in through `edit` (ADR 0146).

<!-- /#2625 -->

## Write Distractor pools: `write-pools`

<!-- #2686 -->

```sh
pnpm content write-pools --all --kind word --edition uk --snapshot snapshot.json
pnpm content write-pools w_k3x9qa i_m2p7rd --edition uk
pnpm content write-pools --all --kind idiom --edition uk --via api --batch 30
```

Writes a Distractor pool (ADR 0232) for each Word or Idiom named by id, or for every live one of `--kind` with `--all`, from the content snapshot. For each: 20 candidates in the Core's own order (`poolCandidates`: for a Word, the live Words of its part of speech by `distractorOrder`, never a homonym or a synonym; for an Idiom, the live Idioms that play Idiom Meaning, of its Idiom Type first); the writer (`--writer`, default `claude-opus-5-6`, rules in `POOL_WRITER_SYSTEM` of `src/write-pools.ts`) keeps 6 to 10 of them; the blind solver (`--solver`, default `claude-sonnet-5-6`, never the writer) sees the Entry and the kept options, never the writer's reasons, and each it says could be right is dropped. Fewer than 6 left: the writer tops the pool up from the next 20, up to three windows. A writer answer that is not 1 to 10 distinct ids of the window, at least what the pool lacks, is asked again once. The result is `pass` (at most 10 kept; 3 to 5 once the candidates ran out, a short pool) with the day of the run as `distractorsCheckedOn`, `fail` (the candidates ran out under 3) or `error`.

Batches, resume, the printed lines and `--via` work as in `write-distractors`; `--out` defaults to `tools/sourcing/review/write-pools/<time>/` (git-ignored). `batch-NN.json` holds the passed Entries with their new `distractorIds`, for `edit word` or `edit idiom` after the owner's yes; `batch-NN.html` is the БУЛО / СТАЛО page: the Entry, its pool before and after with each kept one's reason, and what the solver dropped and why. It never writes to the content database (ADR 0146).

<!-- /#2686 -->

## Import a content snapshot: `import --edition --snapshot`

```sh
pnpm content import --edition uk --snapshot <file> [--override]
```

Imports a content snapshot saved to a file into the backend's Postgres through the backend's own command, which reads `DATABASE_URL` and `EDITIONS_DIR`, through the content rules: CI, Maestro and `pnpm dev` seed an empty database from `editions/uk/seed-snapshot.json`. The repository keeps no content folder to import.

## Word depth from a review file: `word-depth`

```sh
pnpm content word-depth <review.json> --edition uk [--apply] [--description <text>]
```

Writes the approved rows of a word-depth review file (`.review-*/word-depth-wave-*.json`: one Short Definition or etymology per row, `id`, `lemma`, `field`, `before`, `after`, `source`, `note`, `approved`) through `edit`, one edit per Word and one batch per run. Only rows with `"approved": true` count, after the owner's yes (ADR 0146); an Агент's edit is a held draft the owner publishes in the Content queue (ADR 0220).

- Without `--apply`, a dry run: it reads each Word and prints `would edit <id> <lemma>: <field> → «…»`, opening no batch.
- A field that no longer holds `before` was changed since the review: it is skipped and printed on stderr, as is a Retired Word. A field that already holds `after` is skipped quietly, so a second run writes nothing twice.
- The last line counts the Words and fields written, skipped and refused; any refusal exits 1.

## Subcategories of many Words: `subcategories`

```sh
pnpm content subcategories <file.json> --edition uk [--apply] [--description <text>]
```

Sets the Subcategory (ADR 0239) of each Word of a JSON file through `edit`, one edit per Word and one batch per run. An Агент's edit is a held draft the owner publishes in the Content queue (ADR 0220).

- A Word id of the file has `"<subcategory id>"` of the Category it stays in, or a move to another Category, `{ "from": "<category id>", "category": "<category id>", "subcategory": "<subcategory id>" }`, with `null` for no Subcategory.
- Without `--apply`, a dry run: it reads each Word and prints `would edit <id> <lemma>: <category id>, <subcategory id>`, or `would move` with both places, opening no batch.
- A Subcategory that is not of the Word's Category is refused and not sent, and so is a move of a Word no longer in its `from`. A Retired Word is skipped and printed; a Word already in its place is skipped quietly.
- The last line counts the Words written, skipped and refused; any refusal exits 1.
- The backend must know the field and the Categories first: one deployed before them refuses the edit.
