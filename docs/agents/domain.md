# Domain docs

How the engineering skills consume this repo's domain documentation. Single-context repo.

## Where they live

- **`CONTEXT.md`** at the repo root is the glossary. Wherever a skill says `GLOSSARY.md`, read `CONTEXT.md`. Do not create a `GLOSSARY.md` or a `GLOSSARY-MAP.md`.
- **`docs/adr/`** holds the decisions; every ADR opens with a one-line `summary:`, and `pnpm -s adr:index` prints them as the index (ADR 0193); the index is never committed.

## How to read them

`CONTEXT.md` is over 50 KB. Never read it whole: `grep -n` it for the terms your change names and read those entries. Grep the index first (`pnpm -s adr:index | grep -i <term>`), then read only the ADRs that touch your area.

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a hypothesis, a test name), use the term as `CONTEXT.md` defines it, and avoid the words each term lists under _Avoid_.

If the concept is not in the glossary yet, either you are inventing language the project does not use (reconsider) or there is a real gap: `/mattpocock-skills:domain-modeling` adds the term to `CONTEXT.md`.

## What an ADR holds

An ADR says what was decided, why, what it costs and what was rejected, in about 400 words; one that carries many decisions may take twice that. Numbers, field names, routes and steps live in the code, and the ADR names the file when it is hard to find. A sentence that a code change would make untrue belongs in the code, not in the ADR. Amending an ADR rewrites it as it now stands; it adds no history.

## Flag ADR conflicts

`CONTEXT.md` and the ADRs override tickets and specs. If your output contradicts an ADR, stop and report it to the owner rather than overriding it:

> _Contradicts ADR 0007 (…), but worth reopening because…_

## An ADR that blocks

An ADR that blocks sensible work (the code or a later decision has moved on, or following it costs far more than it saves) is never worked around and never followed in silence. Stop and propose to the owner a short superseding ADR: what the old one says, what blocks, what the new one would say. Only the owner's yes makes it a decision; until then the old ADR holds.

## ADR cleanup at the end of a version

The last PR of a version (milestone) is followed by one docs PR that sweeps `docs/adr/`: every ADR the version made untrue is marked superseded or amended in its file and in its `summary:` line, and every ADR that blocks goes to the owner as a proposal, as above.

A new decision is recorded as an ADR in the same change, numbered by `pnpm -s adr:index --next`, with a one-line `summary:` frontmatter on top of the file. An ADR it amends or supersedes gets its `summary:` updated; a number that goes without a file gets a line in `docs/adr/retired.md`. Never write `docs/adr/README.md`: it is generated and gitignored.
