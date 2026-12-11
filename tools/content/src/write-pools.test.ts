import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Idiom, Word } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import {
  POOL_WRITER_SYSTEM,
  poolWriterPrompt,
  writePoolsCommand,
  type PoolSolver,
  type PoolSolverRequest,
  type PoolWriter,
  type PoolWriterRequest,
} from './write-pools';

const USAGE = { input: 1000, output: 200, cacheRead: 0, cacheWrite: 0 };

const word = (lemma: string, overrides: Partial<Word> = {}): Word => ({
  kind: 'word',
  id: `w_${lemma}`,
  lemma,
  stress: [0],
  partOfSpeech: 'adverb',
  primaryDefinition: `Значення слова ${lemma}.`,
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'time',
  rarity: 4,
  sources: [{ title: 'СУМ-11' }],
  correctionIds: [],
  retired: false,
  ...overrides,
});

const ASKED = word('ранесенько', { primaryDefinition: 'Дуже рано.' });
/** Forty candidates in the Core's order: the writer sees them twenty at a time. */
const CANDIDATES = Array.from({ length: 40 }, (_, index) => word(`слово${String(index + 1)}`));
const candidates = (_asked: Word | Idiom, skip: number, count: number) =>
  CANDIDATES.slice(skip, skip + count);

const kept = (ids: readonly string[]) =>
  JSON.stringify({ kept: ids.map((id) => ({ id, why: `пасує до теми ${id}` })) });
/** How the fake solver judges an option: right in a direction, silly, or fine. */
type Flag = 'guess' | 'meaning' | 'silly';
const verdicts = (
  ids: readonly string[],
  flags: Readonly<Record<string, Flag>> = {},
  twins: readonly (readonly [string, string])[] = [],
) =>
  JSON.stringify({
    verdicts: ids.map((id) => ({
      id,
      fitsShownMeaning: flags[id] === 'guess',
      fitsShownEntry: flags[id] === 'meaning',
      silly: flags[id] === 'silly',
      reason: flags[id] === undefined ? 'інше значення' : `погане: ${flags[id]}`,
    })),
    twins: twins.map(([one, other]) => ({ one, other, reason: 'означають те саме' })),
  });
const idsOf = (from: number, to: number) => CANDIDATES.slice(from - 1, to).map(({ id }) => id);

/** A writer with no network: each call gives the next scripted answer. */
function fakeWriter(answers: readonly string[]): PoolWriter & { asked: PoolWriterRequest[] } {
  const asked: PoolWriterRequest[] = [];
  return {
    asked,
    write(request) {
      asked.push(request);
      const text = answers[asked.length - 1];
      if (text === undefined) return Promise.reject(new Error('no scripted answer'));
      return Promise.resolve({ text, usage: USAGE });
    },
  };
}

/** A solver with no network: flags the ids it is given (`could be right` by default) and names twins. */
function fakeSolver(
  flagged: readonly string[] | Readonly<Record<string, Flag>> = [],
  twins: readonly (readonly [string, string])[] = [],
): PoolSolver & { asked: PoolSolverRequest[] } {
  const asked: PoolSolverRequest[] = [];
  const flags: Record<string, Flag> = Array.isArray(flagged)
    ? Object.fromEntries((flagged as readonly string[]).map((id) => [id, 'guess' as const]))
    : { ...(flagged as Readonly<Record<string, Flag>>) };
  return {
    asked,
    ask(request) {
      asked.push(request);
      return Promise.resolve({
        text: verdicts(
          request.options.map(({ id }) => id),
          flags,
          twins,
        ),
        usage: USAGE,
      });
    },
  };
}

function io() {
  const lines: string[] = [];
  const problems: string[] = [];
  return {
    lines,
    problems,
    print: (line: string) => lines.push(line),
    problem: (line: string) => problems.push(line),
  };
}

async function run(
  asked: readonly (Word | Idiom)[],
  writer: PoolWriter,
  solver: PoolSolver,
  options: { batch?: number; out?: string } = {},
) {
  const out = options.out ?? mkdtempSync(join(tmpdir(), 'write-pools-'));
  const terminal = io();
  const code = await writePoolsCommand(asked, {
    writer,
    solver,
    candidates,
    writerModel: 'claude-opus-4-6',
    solverModel: 'claude-sonnet-4-6',
    batch: options.batch ?? 20,
    out,
    io: terminal,
    checkedOn: CHECKED_ON,
  });
  const drafts = (name: string): Record<string, unknown>[] =>
    JSON.parse(readFileSync(join(out, `batch-${name}.json`), 'utf8')) as Record<string, unknown>[];
  const page = (name: string) => readFileSync(join(out, `batch-${name}.html`), 'utf8');
  return { code, out, terminal, drafts, page };
}

/** The day of the run, which every drafted pool carries as the day it was checked (ADR 0232). */
const CHECKED_ON = '2026-12-11';

describe('pnpm content write-pools: candidates, writer, blind solver', () => {
  it("offers the writer the Core's first 20 candidates and drafts the kept ones the solver passes", async () => {
    const writer = fakeWriter([kept(idsOf(1, 8))]);
    const solver = fakeSolver();
    const { code, drafts } = await run([ASKED], writer, solver);

    expect(code).toBe(0);
    expect(writer.asked[0]?.candidates.map(({ id }) => id)).toEqual(idsOf(1, 20));
    expect(drafts('01')).toEqual([
      { ...ASKED, distractorIds: idsOf(1, 8), distractorsCheckedOn: CHECKED_ON },
    ]);
  });

  it('drops each kept one the blind solver says could be right', async () => {
    const writer = fakeWriter([kept(idsOf(1, 9))]);
    const solver = fakeSolver(['w_слово2', 'w_слово5']);
    const { drafts, page } = await run([ASKED], writer, solver);

    expect(drafts('01')[0]?.['distractorIds']).toEqual(
      idsOf(1, 9).filter((id) => id !== 'w_слово2' && id !== 'w_слово5'),
    );
    expect(page('01')).toContain('погане: guess');
  });

  it('drops one that fits either way the games ask, and one that is silly beside the asked Entry', async () => {
    const solver = fakeSolver({ w_слово2: 'guess', w_слово3: 'meaning', w_слово4: 'silly' });
    const { drafts, page } = await run([ASKED], fakeWriter([kept(idsOf(1, 9))]), solver);

    expect(drafts('01')[0]?.['distractorIds']).toEqual(
      idsOf(1, 9).filter((id) => !['w_слово2', 'w_слово3', 'w_слово4'].includes(id)),
    );
    expect(page('01')).toContain('погане: meaning');
    expect(page('01')).toContain('погане: silly');
  });

  it('keeps one of two options that mean nearly the same, the one kept first', async () => {
    const solver = fakeSolver([], [['w_слово2', 'w_слово5']]);
    const { drafts, page } = await run([ASKED], fakeWriter([kept(idsOf(1, 8))]), solver);

    expect(drafts('01')[0]?.['distractorIds']).toEqual(
      idsOf(1, 8).filter((id) => id !== 'w_слово5'),
    );
    expect(page('01')).toContain('означають те саме');
  });

  it("drops a later window's option that twins one already in the pool", async () => {
    const writer = fakeWriter([kept(idsOf(1, 5)), kept(idsOf(21, 23))]);
    const solver = fakeSolver([], [['w_слово22', 'w_слово3']]);
    const { drafts } = await run([ASKED], writer, solver);

    expect(drafts('01')[0]?.['distractorIds']).toEqual([...idsOf(1, 5), 'w_слово21', 'w_слово23']);
    expect(solver.asked[1]?.pool.map(({ id }) => id)).toEqual(idsOf(1, 5));
  });

  it("asks the solver blind: the asked Entry and the kept options, never the writer's reasons", async () => {
    const solver = fakeSolver();
    await run([ASKED], fakeWriter([kept(idsOf(1, 6))]), solver);

    const [request] = solver.asked;
    expect(request?.asked).toEqual({
      id: ASKED.id,
      text: 'ранесенько',
      meaning: 'Дуже рано.',
      extra: [],
    });
    expect(request?.options.map(({ id }) => id)).toEqual(idsOf(1, 6));
    expect(JSON.stringify(request)).not.toContain('пасує до теми');
  });

  it("shows the solver the asked Entry's extra Definitions, as the games may", async () => {
    const asked = word('рано', {
      primaryDefinition: 'Вдосвіта.',
      extraDefinitions: ['Передчасно.'],
    });
    const solver = fakeSolver();
    await run([asked], fakeWriter([kept(idsOf(1, 6))]), solver);

    expect(solver.asked[0]?.asked.extra).toEqual(['Передчасно.']);
    expect(solver.asked[0]?.pool).toEqual([]);
  });

  it('asks the writer about the next 20 when fewer than 6 survive, and keeps the survivors of both', async () => {
    const writer = fakeWriter([kept(idsOf(1, 6)), kept(idsOf(21, 26))]);
    const solver = fakeSolver(idsOf(1, 4));
    const { code, drafts } = await run([ASKED], writer, solver);

    expect(code).toBe(0);
    expect(writer.asked[1]?.candidates.map(({ id }) => id)).toEqual(idsOf(21, 40));
    expect(drafts('01')[0]?.['distractorIds']).toEqual([...idsOf(5, 6), ...idsOf(21, 26)]);
  });

  it('keeps at most 10 across windows', async () => {
    const writer = fakeWriter([kept(idsOf(1, 6)), kept(idsOf(21, 30))]);
    const solver = fakeSolver(idsOf(1, 3));
    const { drafts } = await run([ASKED], writer, solver);

    expect(drafts('01')[0]?.['distractorIds']).toEqual([...idsOf(4, 6), ...idsOf(21, 27)]);
  });

  it('drafts a short pool of 3 to 5 when the candidates run out under 6', async () => {
    const writer = fakeWriter([kept(idsOf(1, 6)), kept(idsOf(21, 26))]);
    const solver = fakeSolver([...idsOf(1, 6), ...idsOf(21, 23)]);
    const { code, drafts, page } = await run([ASKED], writer, solver);

    expect(code).toBe(0);
    expect(drafts('01')[0]?.['distractorIds']).toEqual(idsOf(24, 26));
    expect(page('01')).not.toContain('FAIL');
  });

  it('gives fail and drafts nothing for an Entry when the candidates run out under 3', async () => {
    const writer = fakeWriter([kept(idsOf(1, 6)), kept(idsOf(21, 26))]);
    const solver = fakeSolver([...idsOf(1, 6), ...idsOf(21, 24)]);
    const { code, drafts, page } = await run([ASKED], writer, solver);

    expect(code).toBe(0);
    expect(drafts('01')).toEqual([]);
    expect(page('01')).toContain('FAIL');
  });

  it('takes the writer at its word when it keeps fewer than 6, or none, and reads the next 20', async () => {
    const few = fakeWriter([kept(idsOf(1, 4)), kept(idsOf(21, 22))]);
    const short = await run([ASKED], few, fakeSolver());
    expect(short.code).toBe(0);
    expect(few.asked[1]?.candidates.map(({ id }) => id)).toEqual(idsOf(21, 40));
    expect(short.drafts('01')[0]?.['distractorIds']).toEqual([...idsOf(1, 4), ...idsOf(21, 22)]);

    const solver = fakeSolver();
    const none = await run([ASKED], fakeWriter([kept([]), kept(idsOf(21, 26))]), solver);
    expect(none.code).toBe(0);
    expect(solver.asked).toHaveLength(1);
    expect(none.drafts('01')[0]?.['distractorIds']).toEqual(idsOf(21, 26));
  });

  it('asks the writer once more when it keeps an id it was not offered, too many or one twice, then errors', async () => {
    const bad = [
      kept([...idsOf(1, 5), 'w_чуже']),
      kept(idsOf(1, 11)),
      kept([...idsOf(1, 5), 'w_слово1']),
    ];
    for (const answer of bad) {
      const retried = await run([ASKED], fakeWriter([answer, kept(idsOf(1, 6))]), fakeSolver());
      expect(retried.drafts('01')[0]?.['distractorIds']).toEqual(idsOf(1, 6));

      const failed = await run([ASKED], fakeWriter([answer, answer]), fakeSolver());
      expect(failed.code).toBe(1);
      expect(failed.drafts('01')).toEqual([]);
      expect(failed.page('01')).toContain('ERROR');
    }
  });

  it('writes an Idiom by its expression and meaning', async () => {
    const asked: Idiom = {
      kind: 'idiom',
      id: 'i_zmusu',
      expression: 'з мусу',
      idiomType: 'idiom',
      primaryDefinition: 'Не з власної волі, а з примусу.',
      extraDefinitions: [],
      examples: [],
      sources: [{ title: 'СФУМ' }],
      retired: false,
    };
    const solver = fakeSolver();
    const { drafts } = await run([asked], fakeWriter([kept(idsOf(1, 7))]), solver);

    expect(solver.asked[0]?.asked).toEqual({
      id: 'i_zmusu',
      text: 'з мусу',
      meaning: 'Не з власної волі, а з примусу.',
      extra: [],
    });
    expect(drafts('01')[0]?.['distractorIds']).toEqual(idsOf(1, 7));
  });
});

describe('the batches', () => {
  it('splits the Entries into batches, each with its drafts and its БУЛО / СТАЛО page', async () => {
    const second = word('зарання', { primaryDefinition: 'Завчасно.' });
    const writer = fakeWriter([kept(idsOf(1, 6)), kept(idsOf(1, 7))]);
    const { out, terminal } = await run([ASKED, second], writer, fakeSolver(), { batch: 1 });

    expect(readdirSync(out).sort()).toEqual([
      'batch-01.html',
      'batch-01.json',
      'batch-02.html',
      'batch-02.json',
    ]);
    expect(terminal.lines.filter((line) => line.startsWith('batch '))).toHaveLength(2);
  });

  it('shows the owner the asked Entry, the pool before and the pool after with each kept one and why', async () => {
    const before = { ...ASKED, distractorIds: idsOf(31, 36) };
    const { page } = await run([before], fakeWriter([kept(idsOf(1, 6))]), fakeSolver());
    const html = page('01');

    expect(html).toContain('БУЛО');
    expect(html).toContain('СТАЛО');
    expect(html).toContain('ранесенько');
    expect(html).toContain('слово31');
    expect(html).toContain('пасує до теми w_слово1');
  });

  it('escapes the text it puts on the page', async () => {
    const asked = { ...ASKED, primaryDefinition: 'Рано <b>&</b>.' };
    const { page } = await run([asked], fakeWriter([kept(idsOf(1, 6))]), fakeSolver());

    expect(page('01')).toContain('Рано &lt;b&gt;&amp;&lt;/b&gt;.');
  });

  it('skips the Entries already in the batch files of --out and numbers on after them', async () => {
    const out = mkdtempSync(join(tmpdir(), 'write-pools-'));
    await run([ASKED], fakeWriter([kept(idsOf(1, 6))]), fakeSolver(), { out });
    const second = word('зарання');
    const writer = fakeWriter([kept(idsOf(1, 6))]);
    const { terminal } = await run([ASKED, second], writer, fakeSolver(), { out });

    expect(writer.asked.map(({ asked }) => asked.id)).toEqual([second.id]);
    expect(terminal.lines).toContain(`${ASKED.id}: skipped, already in batch-01.json`);
    expect(readdirSync(out)).toContain('batch-02.json');
  });
});

describe('what the writer is shown', () => {
  it("carries the ticket's rules: topic, answer type, no synonym, no give-away, plausible", () => {
    for (const rule of [
      'тема',
      'тип відповіді',
      'синонім',
      'довжин',
      'суфікс',
      'стил',
      'правдоподіб',
    ]) {
      expect(POOL_WRITER_SYSTEM).toContain(rule);
    }
    expect(POOL_WRITER_SYSTEM).toMatch(/від 6 до 10/u);
    expect(POOL_WRITER_SYSTEM).toContain('хоч і жодного');
  });

  it('shows the asked Entry and every candidate with its id and meaning', () => {
    const prompt = poolWriterPrompt({ asked: ASKED, candidates: CANDIDATES.slice(0, 2) });

    expect(prompt).toContain('ранесенько');
    expect(prompt).toContain('Дуже рано.');
    expect(prompt).toContain('w_слово1');
    expect(prompt).toContain('Значення слова слово2.');
  });

  it('shows the writer the pool already kept, so a second window tops it up', () => {
    const prompt = poolWriterPrompt({
      asked: ASKED,
      candidates: CANDIDATES.slice(20, 22),
      already: CANDIDATES.slice(0, 2),
    });

    expect(prompt).toContain('слово1');
    expect(prompt).toContain('Уже в пулі');
  });
});

describe('pnpm content write-pools guards', () => {
  const toolDir = fileURLToPath(new URL('..', import.meta.url));
  function cli(args: string[], env: Record<string, string> = {}) {
    const { INIT_CWD: _initCwd, ANTHROPIC_API_KEY: _key, ...rest } = process.env;
    return spawnSync(
      join(toolDir, 'node_modules/.bin/tsx'),
      ['--disable-warning=ExperimentalWarning', join(toolDir, 'src/cli.ts'), ...args],
      { encoding: 'utf8', env: { ...rest, SLOVO_API_URL: '', ...env } },
    );
  }

  it('refuses --all without --kind word or idiom, and a run with neither ids nor --all', () => {
    const run = cli(['write-pools', '--all', '--edition', 'uk']);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/--kind word or --kind idiom/);
    expect(cli(['write-pools', '--all', '--kind', 'tip', '--edition', 'uk']).status).toBe(2);
    expect(cli(['write-pools', '--edition', 'uk']).status).toBe(2);
  });

  it('refuses a solver that is the writer model', () => {
    const run = cli(['write-pools', 'w_a', '--edition', 'uk', '--solver', 'claude-opus-5-5']);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/solver must not be the writer model claude-opus-5-5/);
  });

  it('reads no snapshot it is not given: without one it exits 2 and writes nothing', () => {
    expect(cli(['write-pools', '--all', '--kind', 'word', '--edition', 'uk']).status).toBe(2);
  });
});
