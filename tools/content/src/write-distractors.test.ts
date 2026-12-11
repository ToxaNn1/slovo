import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { blindItem, inCaseOf, seededRandom, type Solver, type SolverQuestion } from './blind-check';
import {
  writeDistractorsCommand,
  WRITER_SYSTEM,
  writerPrompt,
  type Writer,
  type WriterRequest,
} from './write-distractors';

const toolDir = fileURLToPath(new URL('..', import.meta.url));

const CORRECTION = {
  kind: 'correction',
  id: 'c_vykl01',
  nonStandardForm: 'виключення',
  correctionType: 'lexical',
  standardEquivalents: ['виняток', 'вийняток'],
  explanation: 'У значенні «те, що відступає від правила» — виняток.',
  examplePair: {
    nonStandard: 'Це правило без **виключень**.',
    standard: 'Це правило без **винятків**.',
  },
  categoryId: 'calques',
  sources: [{ title: 'Словник' }],
  distractors: ['вилучень', 'випадків', 'вимірів'],
  retired: false,
};

const AT_START = {
  ...CORRECTION,
  id: 'c_pryiom02',
  nonStandardForm: 'приймати участь',
  standardEquivalents: ['брати участь'],
  examplePair: {
    nonStandard: '**Приймаємо** участь у конкурсі.',
    standard: '**Беремо** участь у конкурсі.',
  },
  distractors: undefined,
};

const USAGE = { input: 1000, output: 200, cacheRead: 0, cacheWrite: 0 };

interface Option {
  text: string;
  type: string;
  why: string;
}
const answer = (texts: readonly string[]): string =>
  JSON.stringify({
    distractors: texts.map((text, index): Option => ({
      text,
      type: ['misunderstanding', 'same-situation', 'neutral'][index] ?? 'neutral',
      why: `інше значення ${String(index)}`,
    })),
  });

/** A writer with no network: each call gives the next scripted answer for that Correction. */
function fakeWriter(script: Record<string, readonly string[]>): Writer & {
  readonly asked: WriterRequest[];
} {
  const asked: WriterRequest[] = [];
  const calls = new Map<string, number>();
  return {
    asked,
    write(request) {
      asked.push(request);
      const id = request.question.id;
      const index = calls.get(id) ?? 0;
      calls.set(id, index + 1);
      const text = script[id]?.[index];
      if (text === undefined) return Promise.reject(new Error(`no answer ${String(index)}`));
      return Promise.resolve({ text, usage: USAGE });
    },
  };
}

/**
 * A solver with no network: it holds the standard form for the right answer
 * and lets every Distractor be, except the ones named as "could be right".
 */
function fakeSolver(couldBeRight: readonly string[] = []): Solver & {
  readonly asked: SolverQuestion[];
} {
  const asked: SolverQuestion[] = [];
  const choice = (options: readonly string[], option: string, confidence: number) =>
    JSON.stringify({ choice: options.indexOf(option) + 1, confidence, reason: 'так' });
  return {
    asked,
    ask(question) {
      asked.push(question);
      const text = (() => {
        switch (question.test) {
          case 'optionsOnly':
            return choice(question.options, question.options[3] ?? '', 0.3);
          case 'gap':
            return choice(question.options, question.options[0] ?? '', 0.3);
          case 'distractorAlone':
            return JSON.stringify({
              fits: couldBeRight.includes(question.candidate),
              reason: couldBeRight.includes(question.candidate) ? 'теж норма' : 'ні',
            });
          case 'full': {
            const right = question.options.find((option) =>
              ['винятків', 'Беремо'].includes(option),
            );
            return choice(question.options, right ?? '', 0.9);
          }
        }
      })();
      return Promise.resolve({
        text,
        usage: { input: 100, output: 10, cacheRead: 0, cacheWrite: 0 },
      });
    },
  };
}

function command(
  corrections: readonly { readonly id: string }[],
  writer: Writer,
  solver: Solver,
  options: { rounds?: number; batch?: number; out?: string; concurrency?: number } = {},
) {
  const out = options.out ?? mkdtempSync(join(tmpdir(), 'write-distractors-'));
  const printed: string[] = [];
  const problems: string[] = [];
  const run = writeDistractorsCommand(
    corrections.map((record) => ({ record, origin: record.id })),
    {
      writer,
      solver,
      writerModel: 'claude-opus-5-5',
      solverModel: 'claude-sonnet-5-5',
      random: seededRandom(3),
      rounds: options.rounds ?? 2,
      batch: options.batch ?? 20,
      checkedOn: CHECKED_ON,
      out,
      ...(options.concurrency === undefined ? {} : { concurrency: options.concurrency }),
      io: {
        print: (line) => printed.push(line),
        problem: (line) => problems.push(line),
      },
    },
  );
  return { run, out, printed, problems };
}

const drafts = (out: string, name: string): Record<string, unknown>[] =>
  JSON.parse(readFileSync(join(out, name), 'utf8')) as Record<string, unknown>[];

/** The day of the run, which every passed draft carries as the day its Distractors were checked (ADR 0232). */
const CHECKED_ON = '2026-12-11';

describe('pnpm content write-distractors: write, blind check, rewrite', () => {
  it('writes three Distractors, checks them blind, and passes them in one round', async () => {
    const writer = fakeWriter({ c_vykl01: [answer(['вилучень', 'пропусків', 'змін'])] });
    const solver = fakeSolver();
    const { run, out, printed } = command([CORRECTION], writer, solver);
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(1);
    expect(solver.asked).toHaveLength(8);
    const [draft] = drafts(out, 'batch-01.json');
    expect(draft).toEqual({
      ...CORRECTION,
      distractors: ['вилучень', 'пропусків', 'змін'],
      distractorsCheckedOn: CHECKED_ON,
    });
    expect(printed.join('\n')).toMatch(/batch 01: 1 written: 1 pass, 0 fail, 0 error/);
  });

  it('rewrites a set that fails, telling the writer which test gave which Distractor away and why', async () => {
    const writer = fakeWriter({
      c_vykl01: [
        answer(['вийнятків', 'пропусків', 'змін']),
        answer(['вилучень', 'пропусків', 'змін']),
      ],
    });
    const solver = fakeSolver(['вийнятків']);
    const { run, out } = command([CORRECTION], writer, solver);
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(2);
    const [first, second] = writer.asked;
    expect(first?.feedback).toBeUndefined();
    expect(second?.feedback?.distractors.map((option) => option.text)).toEqual([
      'вийнятків',
      'пропусків',
      'змін',
    ]);
    const prompt = second === undefined ? '' : writerPrompt(second);
    expect(prompt).toContain('вийнятків');
    expect(prompt).toContain('теж норма');
    expect(prompt).toMatch(/c \(each Distractor alone\)/);
    expect(drafts(out, 'batch-01.json')[0]?.['distractors']).toEqual([
      'вилучень',
      'пропусків',
      'змін',
    ]);
  });

  it('stops after --rounds rewrites and gives fail with the last verdict', async () => {
    const bad = answer(['вийнятків', 'пропусків', 'змін']);
    const writer = fakeWriter({ c_vykl01: [bad, bad, bad, bad] });
    const { run, out, printed } = command([CORRECTION], writer, fakeSolver(['вийнятків']), {
      rounds: 2,
    });
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(3);
    expect(printed.join('\n')).toMatch(/0 pass, 1 fail/);
    expect(drafts(out, 'batch-01.json')[0]).not.toHaveProperty('distractorsCheckedOn');
    const html = readFileSync(join(out, 'batch-01.html'), 'utf8');
    expect(html).toContain('FAIL');
    expect(html).toContain('теж норма');
  });

  it('refuses a Distractor that is the right answer or another standard equivalent without asking the solver', async () => {
    const writer = fakeWriter({
      c_vykl01: [
        answer(['Винятків', 'вийняток', 'змін']),
        answer(['вилучень', 'пропусків', 'змін']),
      ],
    });
    const solver = fakeSolver();
    const { run } = command([CORRECTION], writer, solver);
    expect(await run).toBe(0);
    expect(solver.asked).toHaveLength(8);
    expect(writer.asked[1]?.feedback?.problems.join(' ')).toMatch(/винятків.*вийняток/);
  });

  it('gives an error, never a pass, when the writer answers no JSON twice, and exits 1', async () => {
    const malformed = `Ось варіанти: ${'вилучень, пропусків, змін; '.repeat(8)}кінець`;
    const writer = fakeWriter({ c_vykl01: [malformed, malformed] });
    const { run, out, printed } = command([CORRECTION], writer, fakeSolver());
    expect(await run).toBe(1);
    expect(writer.asked).toHaveLength(2);
    expect(printed.join('\n')).toMatch(/0 pass, 0 fail, 1 error/);
    expect(readFileSync(join(out, 'batch-01.html'), 'utf8')).toContain(malformed);
    expect(drafts(out, 'batch-01.json')).toEqual([]);
  });

  it('reads the JSON out of text and a ```json fence around it', async () => {
    const writer = fakeWriter({
      c_vykl01: [
        `Ось три варіанти:\n\`\`\`json\n${answer(['вилучень', 'пропусків', 'змін'])}\n\`\`\`\nСподіваюся, підійде.`,
      ],
    });
    const { run } = command([CORRECTION], writer, fakeSolver());
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(1);
  });

  it('asks the writer again once when its answer is malformed, and goes on with the second', async () => {
    const writer = fakeWriter({
      c_vykl01: ['{"distractors": [', answer(['вилучень', 'пропусків', 'змін'])],
    });
    const { run } = command([CORRECTION], writer, fakeSolver());
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(2);
  });

  it('keeps each option in the case of the first standard equivalent, as the game sets the case', async () => {
    const writer = fakeWriter({ c_pryiom02: [answer(['робимо', 'Маємо', 'даємо'])] });
    const solver = fakeSolver();
    const { run, out } = command([AT_START], writer, solver);
    expect(await run).toBe(0);
    expect(drafts(out, 'batch-01.json')[0]?.['distractors']).toEqual(['робимо', 'маємо', 'даємо']);
    const full = solver.asked.find((question) => question.test === 'full');
    expect(full?.test === 'full' ? full.options.toSorted() : []).toEqual([
      'Беремо',
      'Даємо',
      'Маємо',
      'Робимо',
    ]);
    expect(inCaseOf('Маємо', 'брати')).toBe('маємо');
    expect(inCaseOf('маємо', 'Беремо')).toBe('Маємо');
  });

  it('writes every apostrophe in an option as ʼ (U+02BC), as the base does', async () => {
    const writer = fakeWriter({
      c_vykl01: [answer(["пам'ятей", 'обʼєктів', 'з\u2019їздів'])],
    });
    const { run, out } = command([CORRECTION], writer, fakeSolver());
    expect(await run).toBe(0);
    expect(drafts(out, 'batch-01.json')[0]?.['distractors']).toEqual([
      'памʼятей',
      'обʼєктів',
      'зʼїздів',
    ]);
  });

  it('splits the Corrections into batches, each with its drafts, its page and its tokens and cost', async () => {
    const ok = answer(['вилучень', 'пропусків', 'змін']);
    const writer = fakeWriter({
      c_vykl01: [ok],
      c_pryiom02: [answer(['робимо', 'маємо', 'даємо'])],
    });
    const { run, out, printed } = command([CORRECTION, AT_START], writer, fakeSolver(), {
      batch: 1,
    });
    expect(await run).toBe(0);
    expect(readdirSync(out).toSorted()).toEqual([
      'batch-01.html',
      'batch-01.json',
      'batch-02.html',
      'batch-02.json',
    ]);
    expect(printed[0]).toBe(
      'batch 01: 1 written: 1 pass, 0 fail, 0 error; writer 1000 in, 200 out, about $0.0080; solver 800 in, 80 out, about $0.0024',
    );
  });

  it('shows the owner each item numbered: sentence, right answer, before → after with type and why', async () => {
    const writer = fakeWriter({ c_vykl01: [answer(['вилучень', 'пропусків', 'змін'])] });
    const { run, out } = command([CORRECTION], writer, fakeSolver());
    await run;
    const html = readFileSync(join(out, 'batch-01.html'), 'utf8');
    expect(html).toContain('БУЛО');
    expect(html).toContain('СТАЛО');
    expect(html).toContain('1.');
    expect(html).toContain('Це правило без виключень.');
    expect(html).toContain('винятків');
    expect(html).toContain('випадків');
    expect(html).toContain('пропусків');
    expect(html).toContain('same-situation');
    expect(html).toContain('інше значення 1');
    expect(html).toContain('PASS');
  });

  it('skips a stress trap before asking any model, with the reason, and writes for an anglicism', async () => {
    const stress = {
      ...CORRECTION,
      id: 'c_stress03',
      correctionType: 'wrongStress',
      distractors: undefined,
    };
    const anglicism = { ...CORRECTION, id: 'c_angl04', correctionType: 'anglicism' };
    const writer = fakeWriter({
      c_vykl01: [answer(['вилучень', 'пропусків', 'змін'])],
      c_angl04: [answer(['вилучень', 'пропусків', 'змін'])],
    });
    const solver = fakeSolver();
    const { run, out, printed, problems } = command(
      [stress, CORRECTION, anglicism],
      writer,
      solver,
    );
    expect(await run).toBe(0);
    expect(writer.asked.map((request) => request.question.id)).toEqual(['c_vykl01', 'c_angl04']);
    expect(solver.asked).toHaveLength(16);
    expect(printed).toContain(
      'c_stress03: skipped, a stress trap (wrongStress): the server refuses own Distractors on it',
    );
    expect(printed.join('\n')).not.toMatch(/c_angl04: skipped/);
    expect(problems.join('\n')).not.toMatch(/c_stress03/);
    expect(problems).toContain('c_angl04: pass');
    expect(drafts(out, 'batch-01.json').map((draft) => draft['id'])).toEqual([
      'c_vykl01',
      'c_angl04',
    ]);
    expect(printed.join('\n')).toMatch(/batch 01: 2 written: 2 pass/);
  });

  it('asks no model and writes no batch when every Correction is skipped', async () => {
    const writer = fakeWriter({});
    const solver = fakeSolver();
    const stress = { ...CORRECTION, correctionType: 'wrongStress' };
    const { run, out, printed } = command([stress], writer, solver);
    expect(await run).toBe(0);
    expect(writer.asked).toEqual([]);
    expect(solver.asked).toEqual([]);
    expect(readdirSync(out)).toEqual([]);
    expect(printed[0]).toMatch(/^c_vykl01: skipped, a stress trap/);
  });

  it('escapes the text it puts on the page', async () => {
    const writer = fakeWriter({ c_vykl01: [answer(['<b>вилучень</b>', 'пропусків', 'змін'])] });
    const { run, out } = command([CORRECTION], writer, fakeSolver());
    await run;
    expect(readFileSync(join(out, 'batch-01.html'), 'utf8')).toContain('&lt;b&gt;вилучень');
  });
});

describe('a stopped run keeps its work, and the next one resumes', () => {
  it('writes each finished Correction to its batch files at once, before the next is done', async () => {
    let seen: unknown;
    let out = '';
    const scripted = fakeWriter({
      c_vykl01: [answer(['вилучень', 'пропусків', 'змін'])],
      c_pryiom02: [answer(['Даємо', 'Беремо участь', 'Маємо'])],
    });
    const writer: Writer = {
      write(request) {
        if (request.question.id === 'c_pryiom02' && seen === undefined) {
          seen = {
            json: drafts(out, 'batch-01.json').map((draft) => draft['id']),
            html: readFileSync(join(out, 'batch-01.html'), 'utf8').includes('c_vykl01'),
          };
        }
        return scripted.write(request);
      },
    };
    const started = command([CORRECTION, AT_START], writer, fakeSolver(), { concurrency: 1 });
    out = started.out;
    await started.run;
    expect(seen).toEqual({ json: ['c_vykl01'], html: true });
  });

  it('skips the Corrections already in the batch files of --out and numbers on after them', async () => {
    const out = mkdtempSync(join(tmpdir(), 'write-distractors-'));
    const done = [{ ...CORRECTION, distractors: ['вилучень', 'пропусків', 'змін'] }];
    writeFileSync(join(out, 'batch-01.json'), JSON.stringify(done));
    const writer = fakeWriter({ c_pryiom02: [answer(['Даємо', 'Робимо', 'Маємо'])] });
    const { run, printed } = command([CORRECTION, AT_START], writer, fakeSolver(), { out });
    expect(await run).toBe(0);
    expect(writer.asked.map((request) => request.question.id)).toEqual(['c_pryiom02']);
    expect(drafts(out, 'batch-01.json')).toEqual(done);
    expect(drafts(out, 'batch-02.json').map((draft) => draft['id'])).toEqual(['c_pryiom02']);
    expect(printed.join('\n')).toMatch(/c_vykl01: skipped, already in batch-01\.json/);
  });

  it('asks no model when every Correction is already written', async () => {
    const out = mkdtempSync(join(tmpdir(), 'write-distractors-'));
    writeFileSync(join(out, 'batch-01.json'), JSON.stringify([CORRECTION]));
    const writer = fakeWriter({});
    const { run } = command([CORRECTION], writer, fakeSolver(), { out });
    expect(await run).toBe(0);
    expect(writer.asked).toHaveLength(0);
    expect(readdirSync(out).sort()).toEqual(['batch-01.json']);
  });
});

describe('what the writer is shown', () => {
  it('keeps the owner prompt, and the Correction with every standard equivalent', () => {
    expect(WRITER_SYSTEM).toMatch(/^Ти редактор української мовної гри «Обери правильне»/);
    const parsed = blindItem(CORRECTION, 'c');
    if (parsed.kind !== 'item') throw new Error('does not parse');
    const prompt = writerPrompt({
      question: parsed.item,
      nonStandardForm: 'виключення',
      standardSentence: 'Це правило без винятків.',
      standardEquivalents: ['виняток', 'вийняток'],
      explanation: 'Пояснення.',
    });
    expect(prompt).toContain('Це правило без виключень.');
    expect(prompt).not.toContain('**');
    expect(prompt).toContain('виняток; вийняток');
    expect(prompt).toContain('Пояснення.');
  });
  it("carries the owner's lessons of the pilot: context, length, case and apostrophe", () => {
    expect(WRITER_SYSTEM).toMatch(/не повинно саме підказувати відповідь/);
    expect(WRITER_SYSTEM).toMatch(/контекст речення/);
    expect(WRITER_SYSTEM).toMatch(/довжин/);
    expect(WRITER_SYSTEM).toMatch(/малої літери/);
    expect(WRITER_SYSTEM).toContain('\u02BC');
    expect(WRITER_SYSTEM).not.toMatch(/як у правильної відповіді в реченні/);
  });
  it("carries the owner's review lessons (#2625): gaps, near-copies, short options, the old set", () => {
    expect(WRITER_SYSTEM).toContain('«…»');
    expect(WRITER_SYSTEM).toContain('«щоб не»');
    expect(WRITER_SYSTEM).toContain('«там»');
    expect(WRITER_SYSTEM).toContain('«доти»');
    expect(WRITER_SYSTEM).toMatch(/старого набору/);
  });
  it('shows the writer the old set, so it repeats none of it', () => {
    const parsed = blindItem(CORRECTION, 'c');
    if (parsed.kind !== 'item') throw new Error('does not parse');
    const prompt = writerPrompt({
      question: parsed.item,
      nonStandardForm: 'виключення',
      standardSentence: 'Це правило без винятків.',
      standardEquivalents: ['виняток', 'вийняток'],
      explanation: 'Пояснення.',
      oldSet: ['вилучень', 'випадків', 'вимірів'],
    });
    expect(prompt).toContain('Старий набір: вилучень; випадків; вимірів');
  });
});

describe('the drafts file', () => {
  it('is read back by blind-check --drafts as an array of drafts', async () => {
    const { readDraftFiles } = await import('./input');
    const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
    const file = join(dir, 'batch-01.json');
    writeFileSync(file, JSON.stringify([CORRECTION, AT_START]));
    const read = readDraftFiles(file);
    expect(read.ok && read.drafts.map(({ file: origin }) => origin)).toEqual([
      `${file}[0]`,
      `${file}[1]`,
    ]);
  });
});

describe('pnpm content write-distractors guards', () => {
  function cli(args: string[], env: Record<string, string> = {}) {
    const { INIT_CWD: _initCwd, ANTHROPIC_API_KEY: _key, ...rest } = process.env;
    return spawnSync(
      join(toolDir, 'node_modules/.bin/tsx'),
      ['--disable-warning=ExperimentalWarning', join(toolDir, 'src/cli.ts'), ...args],
      { encoding: 'utf8', env: { ...rest, SLOVO_API_URL: '', ...env } },
    );
  }

  it('refuses a solver that is the writer model', () => {
    const run = cli([
      'write-distractors',
      '--all',
      '--edition',
      'uk',
      '--solver',
      'claude-opus-5-5',
    ]);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/solver must not be the writer model claude-opus-5-5/);
  });

  it('needs ANTHROPIC_API_KEY on --via api only, before it reads anything', () => {
    const run = cli(['write-distractors', '--all', '--edition', 'uk', '--via', 'api']);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/ANTHROPIC_API_KEY is not set/);
    const check = cli(['blind-check', '--edition', 'uk', '--via', 'api']);
    expect(check.status).toBe(2);
    expect(check.stderr).toMatch(/ANTHROPIC_API_KEY is not set/);
  });

  it('refuses an unknown --via and a run with neither ids nor --all', () => {
    expect(cli(['write-distractors', '--all', '--edition', 'uk', '--via', 'web']).status).toBe(2);
    expect(cli(['write-distractors', '--edition', 'uk']).status).toBe(2);
  });

  it('reads no snapshot it is not given: without one it exits 2 and writes nothing', () => {
    const run = cli(['write-distractors', '--all', '--edition', 'uk']);
    expect(run.status).toBe(2);
  });
});
