/**
 * The Content CLI: a thin client of the content write API (ADR 0090), with
 * the Агент token of `$SLOVO_AGENT_TOKEN` and the backend at `$SLOVO_API_URL`:
 *
 *   pnpm content add <kind> <array.json | drafts folder> --edition <id> [--description <text>]
 *   pnpm content edit <kind> <id> <file.json> --edition <id> [--description <text>]
 *   pnpm content retire <kind> <id> --edition <id>
 *   pnpm content retire word <id> --replaced-by <id> --edition <id>
 *   pnpm content flag <kind> <id> --reason <text> --edition <id>
 *   pnpm content have --edition <id> [--kind <kind>]
 *   pnpm content counts --edition <id>
 *   pnpm content check <kind> <array.json | drafts folder> --edition <id>
 *   pnpm content forms <drafts folder | draft> --edition <id> [--cache <dir>]
 *   pnpm content games <drafts folder | draft> --edition <id> [--snapshot <file>]
 *   pnpm content gate <drafts folder> --edition <id> [--sourced] [--snapshot <file>] [--cache <dir>] [--out <file>]
 *   pnpm content rewrite <drafts folder> --edition <id> [--gate <gate.json>] [--writer <model>]
 *   pnpm content verify <ids or drafts> | --changed <earlier snapshot file> --edition <id> [--snapshot <file>] [--book <file>]
 *   pnpm content import --edition <id> [--snapshot <file>] [--override]   (the Edition folder, or a saved snapshot, into the backend's Postgres)
 *   pnpm content blind-check [ids] | --drafts <file | folder> --edition <id> [--snapshot <file>] [--solver <model>] [--writer <model>] [--seed <n>] [--via api|subscription] [--out <dir>]
 *   pnpm content write-distractors [ids] | --all --edition <id> [--snapshot <file>] [--batch <n>] [--rounds <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]
 *   pnpm content word-depth <review.json> --edition <id> [--apply] [--description <text>]
 *   pnpm content subcategories <file.json> --edition <id> [--apply] [--description <text>]
 *   pnpm content write-pools [ids] | --all --kind word|idiom --edition <id> [--snapshot <file>] [--batch <n>] [--via api|subscription] [--solver <model>] [--writer <model>] [--seed <n>] [--out <dir>]
 *   pnpm content conveyor words --edition <id> --target <n> [--chunk 25] [--pos <shares>] [--rarity <shares>] [--rounds 2] [--letters <letters>] [--exclude <list file>]...
 *   pnpm content dedupe words --edition <id> [--apply]
 *
 * `add`, `edit`, `retire` and `flag` open one batch per run, `--description`
 * saying what it is about on its card in the Content queue, and print the
 * API's answer for each record (./writes.ts). `have` and `counts` print the
 * content snapshot and the content report (./have.ts). `check` runs the
 * shared content rules on the input locally and sends nothing. `forms`
 * prints the verb aspect and plural-only mark the dictionary suggests for
 * each Word draft, for the agent to confirm (./forms.ts). `games` prints the
 * options the games would give each Word draft among the live Words
 * (./games.ts). `gate` gives each Word draft of a folder one verdict,
 * `pass`, `fix` or `drop`, from verify (`--sourced`) or from forms, check,
 * games and have, and writes them to `gate.json` (./gate.ts). `rewrite` is
 * the model step: on the Word drafts not yet in the Edition's own words (or
 * those a sourced `gate.json` passed) it assigns the Category and rewrites
 * the text, and on the `fix` drafts of a rewritten `gate.json` it changes
 * only what the gate flagged, through `claude -p` on the subscription, and
 * prints the tokens of every call (./rewrite.ts). `verify`
 * checks quotes against their source pages (./verify.ts): the records of the
 * content snapshot (`--snapshot <file>`, else the backend's), or drafts, so a
 * wave verifies them before `add`; drafts alone need no snapshot. The CLI never writes to the Edition folder
 * and reads only its config. `$SLOVO_EDITIONS_DIR` points the tool at another
 * editions folder, as the tests do. `blind-check` asks a solver model, never
 * the writer of the Distractors, whether Corrections' own Distractors give the
 * standard form away (./blind-check.ts); it writes a Markdown and a JSON
 * report and changes no content. `write-distractors` writes Corrections' own
 * Distractors, blind-checks them and rewrites the failures
 * (./write-distractors.ts); it writes drafts and a БУЛО / СТАЛО page per
 * batch and changes no content. `write-pools` writes Words' and Idioms'
 * Distractor pools from the Core's own order of candidates, a writer keeping
 * 6 to 10 (3 to 5 once the candidates run out) and the blind solver dropping each that could be right
 * (./write-pools.ts); it too writes drafts and a БУЛО / СТАЛО page per batch
 * and changes no content. All three ask the models through the Claude
 * subscription (`claude -p`), or with `--via api` on `$ANTHROPIC_API_KEY`
 * (./backends.ts). `conveyor words` runs the Word conveyor (./conveyor.ts):
 * pick, source, verify, the model step, the gate and one held Batch per
 * chunk, until `--target` Words are held; it reads `SLOVO_AGENT_TOKEN` and
 * `SLOVO_API_URL` from `~/projects/SLOVO/.env` when the environment lacks them.
 * `dedupe words` finds the Word drafts of the held Batches that an earlier
 * Batch already holds and, with `--apply`, withdraws them (./dedupe.ts).
 * `subcategories` sets the Subcategory of the Words a JSON file names, a dry
 * run without `--apply` (./subcategories.ts).
 */

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { apiFromEnv, recordKind } from './api';
import { CLI_ARGS, here, openedEdition, terminal, usage, USAGE } from './cli-shared';
import { counts, have } from './have';
import { add, check, edit, flag, retire } from './writes';

/** The commands of ./tool-commands.ts, which the CLI imports only when one runs. */
const TOOL_COMMANDS: ReadonlySet<string> = new Set([
  'blind-check',
  'write-distractors',
  'write-pools',
  'conveyor',
  'forms',
  'games',
  'gate',
  'rewrite',
  'verify',
  'word-depth',
  'subcategories',
  'dedupe',
]);

/**
 * Imports a content snapshot saved to a file into the
 * content tables through the backend's own command, which reads DATABASE_URL
 * and EDITIONS_DIR (ADR 0090): the import is the backend's, the CLI only names it.
 */
function importIntoDatabase(
  editionId: string,
  { override, snapshot }: { override: boolean; snapshot: string },
): number {
  const args = ['--silent', '--filter', '@slovo/backend', 'import-content', '--edition', editionId];
  // The backend's command runs in its package: name the file from where pnpm ran.
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  args.push('--snapshot', resolve(cwd, snapshot));
  if (override) args.push('--override');
  const { status } = spawnSync('pnpm', args, { stdio: 'inherit' });
  return status ?? 1;
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs(CLI_ARGS);
  const [command, ...rest] = positionals;
  const editionId = values.edition;
  if (editionId === undefined) {
    console.error(USAGE);
    return 2;
  }
  if (command === 'import' && rest.length === 0 && values.snapshot !== undefined) {
    return importIntoDatabase(editionId, {
      override: values.override === true,
      snapshot: values.snapshot,
    });
  }
  if (command !== undefined && TOOL_COMMANDS.has(command)) {
    const { runTool } = await import('./tool-commands');
    return runTool(command, rest, values, editionId);
  }
  const [kindName, ...args] = rest;
  const kind = recordKind(kindName);
  const api =
    kind === undefined && !['have', 'counts'].includes(command ?? '')
      ? undefined
      : apiFromEnv((line) => {
          terminal.problem(line);
        });
  if (command === 'have' && rest.length === 0) {
    const only = values.kind === undefined ? undefined : recordKind(values.kind);
    if (values.kind !== undefined && only === undefined) return usage();
    return api === undefined ? 1 : have(api, { editionId, kind: only }, terminal);
  }
  if (command === 'counts' && rest.length === 0) {
    return api === undefined ? 1 : counts(api, { editionId }, terminal);
  }
  if (kind === undefined) return usage();
  const [first, second] = args;
  if (command === 'add' && args.length === 1 && first !== undefined) {
    return api === undefined
      ? 1
      : add(api, { editionId, kind, path: here(first), description: values.description }, terminal);
  }
  if (command === 'edit' && args.length === 2 && first !== undefined && second !== undefined) {
    return api === undefined
      ? 1
      : edit(
          api,
          { editionId, kind, id: first, file: here(second), description: values.description },
          terminal,
        );
  }
  const replacedBy = values['replaced-by'];
  // Only the retire of a Word names the Word that replaces it (ADR 0214).
  if (replacedBy !== undefined && (command !== 'retire' || kind !== 'word')) return usage();
  if (command === 'retire' && args.length === 1 && first !== undefined) {
    return api === undefined
      ? 1
      : retire(
          api,
          { editionId, kind, id: first, replacedBy, description: values.description },
          terminal,
        );
  }
  if (
    command === 'flag' &&
    args.length === 1 &&
    first !== undefined &&
    values.reason !== undefined
  ) {
    const reason = values.reason;
    return api === undefined ? 1 : flag(api, { editionId, kind, id: first, reason }, terminal);
  }
  if (command === 'check' && args.length === 1 && first !== undefined) {
    const edition = openedEdition(editionId);
    if (typeof edition === 'number') return edition;
    if (api === undefined) return 1;
    const path = here(first);
    const today = new Date();
    return check(api, { editionId, kind, path, config: edition.config, today }, terminal);
  }
  return usage();
}

process.exitCode = await main();
