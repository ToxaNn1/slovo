import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WordSchema } from '@slovo/contracts';
import { inEffectWithoutRules, loadShippedEdition } from '@slovo/core';
import { EDITIONS_DIR, openEditionWithSnapshot } from '@slovo/language-pack/edition';
import { ukrainianSnapshot } from '@slovo/language-pack/test-support';
import type { Fetch, SourcingResult } from '@slovo/sourcing';

import type { Model, ModelCall } from './backends';
import { OBVIOUS_SYSTEM, SENSE_SYSTEM } from './checks';
import {
  conveyWords,
  countRequests,
  crossReferencePrefilter,
  noPrefilter,
  runMetrics,
  runSummary,
  type ConveyorPorts,
  type ConveyorRequest,
  type Picker,
  type Sourcer,
} from './conveyor';
import { BATCH, backend, refused, type Call } from './test-support';

const seed = ukrainianSnapshot();
const ukrainian = openEditionWithSnapshot(EDITIONS_DIR, 'uk', seed);
const GAMES = inEffectWithoutRules(
  loadShippedEdition(JSON.parse(readFileSync(ukrainian.path('config'), 'utf8'))),
);
/** 10.12.2026 21:30 UTC: the run is named by it. */
const NOW = Date.UTC(2026, 11, 10, 21, 30);
const RUN = '20261210-2130';

const GOROH = 'https://goroh.pp.ua/Тлумачення/';
const SUM = 'Тлумачний словник української мови в 11 томах';
const OWN = 'Власна лексикографічна редакція';
const USAGE = { input: 900, output: 120, cacheRead: 0, cacheWrite: 0 };

/** A Word as the rewrite leaves it: own Definition, own source. */
function live(id: string, lemma: string, primaryDefinition: string, more = {}) {
  return WordSchema.parse({
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'noun',
    gender: 'masculine',
    primaryDefinition,
    categoryId: 'household-crafts',
    rarity: 3,
    sources: [{ title: OWN }],
    ...more,
  });
}

/** The live Words every chunk is gated against. */
const LIVE = [
  live('w_live01', 'якір', 'Важкий гак на ланцюзі, що тримає судно на одному місці.'),
  live('w_live02', 'бакен', 'Плавучий знак на воді, що показує безпечний шлях суднам.'),
  live('w_live03', 'штурвал', 'Колесо з руків’ями, яким стерновий повертає кермо судна.'),
  live('w_live04', 'кабестан', 'Лебідка з вертикальним валом, якою на судні тягнуть якір.'),
  live('w_live05', 'трюм', 'Нижнє приміщення судна, де возять вантаж через море.'),
  live('w_live06', 'шкот', 'Снасть, якою тягнуть нижній кут вітрила до вітру.'),
  live('w_live08', 'весло', 'Довга жердина з лопаттю, якою гребуть, щоб рухати човен.', {
    gender: 'neuter',
  }),
  live('w_live09', 'кермо', 'Пристрій на кормі, яким повертають судно в потрібний бік.', {
    gender: 'neuter',
  }),
];
const SNAPSHOT = { ...seed, words: LIVE };

/** What the dictionary says, and what the model writes, of each candidate. */
interface Candidate {
  readonly lemma: string;
  readonly gender: string;
  /** The quote `source:words` takes from the page. */
  readonly quote: string;
  /** The model's own Definition; `none` answers no Category. */
  readonly own: string;
}

const CANDIDATES: Readonly<Record<string, Candidate>> = {
  ковадло: {
    lemma: 'ковадло',
    gender: 'neuter',
    quote: 'Залізна підставка, на якій кують метал.',
    own: 'Залізна підставка, на якій коваль кує розпечений метал.',
  },
  молот: {
    lemma: 'молот',
    gender: 'masculine',
    quote: 'Великий важкий молоток для кування.',
    own: 'Великий важкий інструмент, яким коваль б’є по розпеченому залізу.',
  },
  обух: {
    lemma: 'обух',
    gender: 'masculine',
    quote: 'Тупий бік сокири.',
    own: 'none',
  },
  весло: {
    lemma: 'весло',
    gender: 'neuter',
    quote: 'Жердина з лопаттю.',
    own: 'Довга жердина з широкою лопаттю, якою гребуть у човні.',
  },
};

/** A Word draft as `source:words` writes it, its Category left as `?`. */
function sourcedDraft(id: string, { lemma, gender, quote }: Candidate) {
  return {
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'noun',
    gender,
    primaryDefinition: quote,
    examples: [{ text: `Біля кузні лежав ${lemma}.`, author: 'Іван Франко' }],
    rarity: 3,
    sources: [{ title: 'Горох: тлумачення (СУМ-11)', url: `${GOROH}${lemma}` }],
  };
}

/** A goroh page that holds the quote in one dictionary block. */
function page(quote: string) {
  return (
    `<html><body><div class="article-block"><h2><span class="uppercase">слово</span></h2>` +
    `<div class="article-body">${quote}</div><div class="source-info">${SUM}</div></div></body></html>`
  );
}

let workDir: string;
let reviewDir: string;
let cacheDir: string;

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'slovo-conveyor-'));
  reviewDir = join(workDir, 'review', 'conveyor');
  cacheDir = join(workDir, 'cache');
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

/** What a fake sourcing run does with each Lemma of its list. */
type Sourced = 'ready' | 'no-entry' | 'fetch-failed' | 'cross-reference';

/**
 * A sourcing run of saved results: for each Lemma of the list it writes the
 * draft `source:words` would, or reports the flag. It never runs twice at once.
 */
function fakeSourcer(outcomes: Readonly<Record<string, Sourced>>) {
  const lists: string[] = [];
  let running = 0;
  let next = 0;
  const sourcer: Sourcer = async ({ list, outDir }) => {
    running += 1;
    if (running > 1) throw new Error('two sourcing runs at once');
    lists.push(list);
    await Promise.resolve();
    const words = join(outDir, 'words');
    rmSync(words, { recursive: true, force: true });
    for (const folder of ['drafts', 'incomplete'])
      mkdirSync(join(words, folder), { recursive: true });
    const lemmas = list
      .split('\n')
      .map((line) => line.replace(/#.*/, '').trim())
      .filter((line) => line !== '')
      .map((line, index) => {
        const lemma = line.split(/\s+/)[0] ?? '';
        const outcome = outcomes[lemma] ?? 'no-entry';
        const candidate = CANDIDATES[lemma];
        if ((outcome === 'ready' || outcome === 'cross-reference') && candidate !== undefined) {
          const id = `w_src${String(++next).padStart(3, '0')}`;
          writeFileSync(
            join(words, 'drafts', `${id}.json`),
            JSON.stringify(sourcedDraft(id, candidate)),
          );
          const flags =
            outcome === 'cross-reference'
              ? [{ kind: 'cross-reference' as const, message: 'Те саме, що молоток' }]
              : [{ kind: 'category-unassigned' as const, message: 'assign one' }];
          return {
            lemma,
            line: index + 1,
            flags: [],
            drafts: [
              {
                id,
                file: `drafts/${id}.json`,
                ready: true,
                headword: lemma.toUpperCase(),
                issues: [],
                flags,
                summary: { text: lemma, group: '?', examples: 1, definition: candidate.quote },
              },
            ],
          };
        }
        return {
          lemma,
          line: index + 1,
          drafts: [],
          flags: [
            outcome === 'fetch-failed'
              ? { kind: 'fetch-failed' as const, message: 'goroh kept refusing' }
              : { kind: 'no-entry' as const, message: 'СУМ-11 has no article' },
          ],
        };
      });
    running -= 1;
    const result: SourcingResult = {
      ok: true,
      report: {
        lemmas,
        requests: { network: 0, cached: 0, backoffs: 0, unreachable: {} },
        durationMs: 0,
      },
      reportFile: join(words, 'review-report.md'),
    };
    return result;
  };
  return { sourcer, lists };
}

/** A picker of saved lists, one per chunk; it records what it was told to leave out. */
function fakePicker(...lists: string[][]) {
  const excluded: string[][] = [];
  const picker: Picker = ({ count, exclude }) => {
    excluded.push([...exclude].toSorted());
    const lemmas = (lists.shift() ?? []).slice(0, count);
    return Promise.resolve({
      ok: true,
      list: lemmas.map((lemma) => `${lemma} ? 3 # noun, Zipf 0`).join('\n'),
    });
  };
  return { picker, excluded };
}

/** Saved goroh pages: every candidate's quote is on its page. A page not saved answers 404. */
function fakeFetch() {
  const asked: string[] = [];
  const fetch: Fetch = (url) => {
    asked.push(url);
    const candidate = Object.values(CANDIDATES).find(
      ({ lemma }) => encodeURI(`${GOROH}${lemma}`) === url,
    );
    return Promise.resolve(
      candidate === undefined
        ? { status: 404, body: '' }
        : { status: 200, body: page(candidate.quote) },
    );
  };
  return { fetch, asked };
}

/** What the model's two checks find: the obvious Lemmas, and the Examples in another sense. */
interface Checks {
  readonly obvious?: readonly string[];
  readonly offSense?: (lemma: string, example: string) => boolean;
}

/** The answer to a check's call (./checks.ts), read off its numbered prompt; none for a rewrite. */
function checkAnswer(call: ModelCall, checks: Checks = {}): string | undefined {
  if (call.system === OBVIOUS_SYSTEM) {
    const words = [...call.prompt.matchAll(/^(\d+)\. (\S+) — /gmu)].map(([, n, lemma]) => ({
      n: Number(n),
      obvious: checks.obvious?.includes(lemma ?? '') ?? false,
      reason: 'Це слово знає кожен.',
    }));
    return JSON.stringify({ words });
  }
  if (call.system === SENSE_SYSTEM) {
    const examples = call.prompt.split('\n\n').flatMap((block) => {
      const head = /^(\d+)\. (\S+)$/mu.exec(block);
      if (head === null) return [];
      return [...block.matchAll(/^Приклад (\d+): (.+)$/gmu)].map(([, example, text]) => ({
        n: Number(head[1]),
        example: Number(example),
        fits: !(checks.offSense?.(head[2] ?? '', text ?? '') ?? false),
        reason: 'Інше значення.',
      }));
    });
    return JSON.stringify({ examples });
  }
  return undefined;
}

/** Only the rewrite calls of a model's calls, without the checks'. */
function rewrites(calls: readonly ModelCall[]) {
  return calls.filter(({ system }) => system !== OBVIOUS_SYSTEM && system !== SENSE_SYSTEM);
}

/** The model, rewriting each draft from `CANDIDATES` by the Lemma in its prompt. */
function fakeModel(
  options: { fail?: (call: ModelCall) => Error | undefined; checks?: Checks } = {},
) {
  const calls: ModelCall[] = [];
  const model: Model = {
    complete(call) {
      calls.push(call);
      const failure = options.fail?.(call);
      if (failure !== undefined) return Promise.reject(failure);
      const checked = checkAnswer(call, options.checks);
      if (checked !== undefined) return Promise.resolve({ text: checked, usage: USAGE });
      const candidate = Object.values(CANDIDATES).find(({ lemma }) =>
        call.prompt.includes(`"lemma": "${lemma}"`),
      );
      if (candidate === undefined) return Promise.reject(new Error('no such draft'));
      return Promise.resolve({
        text: JSON.stringify({
          categoryId: candidate.own === 'none' ? 'none' : 'household-crafts',
          primaryDefinition: candidate.own === 'none' ? 'Нічого.' : candidate.own,
          extraDefinitions: [],
          keptExamples: [0],
          ownExamples: [`Коваль поклав ${candidate.lemma} біля горна.`],
          etymology: null,
        }),
        usage: USAGE,
      });
    },
  };
  return { model, calls };
}

/** The backend: the content snapshot, held Batches and their records, as the server keeps them. */
function fakeBackend(
  options: {
    create?: (input: Record<string, unknown>, count: number) => unknown;
    /** Word drafts another machine holds in its own Batch, `b_other`, by Lemma. */
    queued?: readonly string[];
  } = {},
) {
  const held: { lemma: string; primaryDefinition: string; id: string }[] = [];
  let ids = 0;
  const { api, calls } = backend(
    {
      openBatch: () => ({ batchId: BATCH }),
      create: (input) => {
        const record = isRecord(input['fields']) ? input['fields'] : {};
        const id = `w_new${String(++ids).padStart(3, '0')}`;
        const custom = options.create?.(input, ids);
        held.push({
          lemma: String(record['lemma']),
          primaryDefinition: String(record['primaryDefinition']),
          id,
        });
        if (custom instanceof Error) throw custom;
        return {
          status: 'held',
          id,
          recordVersion: 1,
          contentVersion: 41,
          batchId: BATCH,
        };
      },
      batches: () => ({
        batches:
          options.queued === undefined
            ? []
            : [
                {
                  id: 'b_other',
                  editionId: 'uk',
                  author: 'cloud-content',
                  createdAt: '2026-12-10T21:00:00.000Z',
                  description: 'conveyor other chunk 1',
                  added: options.queued.length,
                  changed: 0,
                  overLimit: false,
                  revision: 'batch-1',
                },
              ],
      }),
      batchRecords: ({ batchId }) => ({
        records: (batchId === 'b_other'
          ? (options.queued ?? []).map((lemma, index) => ({
              lemma,
              primaryDefinition: '',
              id: `w_other${String(index)}`,
            }))
          : held
        ).map(({ lemma, primaryDefinition, id }) => ({
          kind: 'word',
          id,
          label: lemma,
          line: primaryDefinition,
          fields: { lemma, primaryDefinition },
          outcome: 'held',
          change: 'added',
          before: null,
        })),
      }),
    },
    { content: { snapshot: () => SNAPSHOT } },
  );
  return { api, calls, held };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function procedures(calls: readonly Call[]) {
  return calls.map(({ procedure }) => procedure).filter((name) => !name.startsWith('/'));
}

function request(ports: ConveyorPorts, more: Partial<ConveyorRequest> = {}): ConveyorRequest {
  return {
    editionId: 'uk',
    target: 2,
    chunk: 3,
    rounds: 2,
    pos: undefined,
    rarity: undefined,
    reviewDir,
    ports,
    ...more,
  };
}

function ports(parts: Partial<ConveyorPorts> & Pick<ConveyorPorts, 'api'>): ConveyorPorts {
  return {
    clock: { now: () => NOW, sleep: () => Promise.resolve() },
    fetch: fakeFetch().fetch,
    cacheDir,
    minIntervalMs: 0,
    model: fakeModel().model,
    edition: { config: ukrainian.config, games: GAMES, suggest: () => ({}) },
    pick: fakePicker().picker,
    prefilter: noPrefilter,
    source: fakeSourcer({}).sourcer,
    log: () => undefined,
    stopRequested: () => false,
    ...parts,
  };
}

describe('the Word conveyor', () => {
  it('takes a chunk from candidate Lemmas to one held Batch with its description', async () => {
    const { api, calls, held } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });

    const result = await conveyWords(request(ports({ api, pick: picker, source: sourcer })));

    expect(result).toMatchObject({ outcome: 'done', run: RUN, held: 2 });
    expect(procedures(calls)).toEqual(['batches', 'openBatch', 'batchRecords', 'create', 'create']);
    expect(calls.find(({ procedure }) => procedure === 'openBatch')?.input).toEqual({
      editionId: 'uk',
      description: `conveyor ${RUN} chunk 1`,
    });
    expect(held.map(({ lemma }) => lemma)).toEqual(['ковадло', 'молот']);
    const created = calls.filter(({ procedure }) => procedure === 'create');
    expect(created.map(({ input }) => input['fields'])).toEqual([
      expect.objectContaining({
        lemma: 'ковадло',
        categoryId: 'household-crafts',
        primaryDefinition: CANDIDATES['ковадло']?.own,
        sources: [{ title: OWN }],
      }),
      expect.objectContaining({ lemma: 'молот', sources: [{ title: OWN }] }),
    ]);
    expect(created.every(({ input }) => input['batchId'] === BATCH)).toBe(true);
    expect(runSummary(join(reviewDir, RUN)).held).toEqual([
      { chunk: 1, lemma: 'ковадло', id: 'w_new001' },
      { chunk: 1, lemma: 'молот', id: 'w_new002' },
    ]);
  });

  it('keeps every dropped Lemma with its stage and reason', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'обух', 'кліщі']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'cross-reference', обух: 'ready' });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer }), { target: 1, chunk: 4 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      { chunk: 1, lemma: 'молот', stage: 'source', reason: 'cross-reference: Те саме, що молоток' },
      { chunk: 1, lemma: 'кліщі', stage: 'source', reason: 'no-entry: СУМ-11 has no article' },
      { chunk: 1, lemma: 'обух', stage: 'rewrite', reason: 'no Category of the Edition fits it' },
    ]);
  });

  it('drops a live Lemma at the gate «вже є» and never adds it', async () => {
    const { api, held } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'весло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', весло: 'ready' });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer }), { target: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(held.map(({ lemma }) => lemma)).toEqual(['ковадло']);
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      { chunk: 1, lemma: 'весло', stage: 'gate', reason: 'вже є: w_live08' },
    ]);
  });

  it('leaves out the Lemmas the Content queue already holds, before any request', async () => {
    const { api } = fakeBackend({ queued: ['Кова́дло', 'шихта'] });
    const { picker, excluded } = fakePicker(['кліщі', 'молот']);
    const { sourcer } = fakeSourcer({ кліщі: 'ready', молот: 'ready' });

    await conveyWords(request(ports({ api, pick: picker, source: sourcer }), { chunk: 2 }));

    expect(excluded[0]).toEqual(['ковадло', 'шихта']);
  });

  it('runs chunks until the target is held, leaving out every Lemma picked before', async () => {
    const { api, calls } = fakeBackend();
    const { picker, excluded } = fakePicker(['ковадло', 'кліщі'], ['молот', 'обценьки']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer }), { chunk: 2 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 2 });
    expect(lists).toHaveLength(2);
    expect(excluded[1]).toEqual(['кліщі', 'ковадло']);
    expect(
      calls
        .filter(({ procedure }) => procedure === 'openBatch')
        .map(({ input }) => input['description']),
    ).toEqual([`conveyor ${RUN} chunk 1`, `conveyor ${RUN} chunk 2`]);
  });

  it('sources the next chunk while the model step works on this one, one sourcing run at a time', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'кліщі'], ['молот', 'обценьки']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const sourcedDuringModel: number[] = [];
    const { model } = fakeModel();
    const watching: Model = {
      async complete(call) {
        // A model-step call takes a while to answer, as a real one does, so the other lane runs.
        if (call.system !== OBVIOUS_SYSTEM) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          sourcedDuringModel.push(lists.length);
        }
        return model.complete(call);
      },
    };

    await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: watching }), { chunk: 2 }),
    );

    // The first model-step call of chunk 1 saw chunk 2 sourced already.
    expect(sourcedDuringModel[0]).toBe(2);
  });

  it('resumes a stopped run without fetching, rewriting or adding twice', async () => {
    const first = fakeBackend({
      // The server keeps the second record, then the answer is lost.
      create: (_input, count) => (count === 2 ? new Error('connection reset') : undefined),
    });
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const pages = fakeFetch();
    const writer = fakeModel();

    const stopped = await conveyWords(
      request(
        ports({
          api: first.api,
          pick: picker,
          source: sourcer,
          fetch: pages.fetch,
          model: writer.model,
        }),
      ),
    );

    expect(stopped).toMatchObject({ outcome: 'stopped', reason: 'api', held: 1 });
    expect(stopped.outcome === 'stopped' && stopped.resume).toContain(
      'pnpm content conveyor words --edition uk',
    );
    const asked = pages.asked.length;
    const modelCalls = writer.calls.length;

    // The same backend, which holds both records of the Batch.
    const again = await conveyWords(
      request(
        ports({
          api: first.api,
          pick: picker,
          source: sourcer,
          fetch: pages.fetch,
          model: writer.model,
        }),
      ),
    );

    expect(again).toMatchObject({ outcome: 'done', run: RUN, held: 2 });
    expect(first.held.map(({ lemma }) => lemma)).toEqual(['ковадло', 'молот']);
    expect(procedures(first.calls).filter((name) => name === 'openBatch')).toHaveLength(1);
    expect(lists).toHaveLength(1);
    expect(pages.asked).toHaveLength(asked);
    expect(writer.calls).toHaveLength(modelCalls);
  });

  it('stops on UNAUTHORIZED and says how to resume', async () => {
    const { api } = backend(
      {
        batches: () => ({ batches: [] }),
        openBatch: () => {
          throw refused('UNAUTHORIZED', 401);
        },
      },
      { content: { snapshot: () => SNAPSHOT } },
    );
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });

    const result = await conveyWords(request(ports({ api, pick: picker, source: sourcer })));

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'unauthorized', held: 0 });
    expect(result.outcome === 'stopped' && result.message).toMatch(/SLOVO_AGENT_TOKEN/);
  });

  it('stops when more than half of a chunk fails to fetch, and sources it again on resume', async () => {
    const { api, calls } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі']);
    const failing = fakeSourcer({ ковадло: 'fetch-failed', молот: 'fetch-failed', кліщі: 'ready' });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: failing.sourcer })),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'fetch-failed' });
    // The Content queue is read, nothing is written.
    expect(procedures(calls)).toEqual(['batches']);

    const healthy = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const again = await conveyWords(request(ports({ api, pick: picker, source: healthy.sourcer })));

    expect(again).toMatchObject({ outcome: 'done', held: 2 });
    expect(healthy.lists[0]).toContain('ковадло');
  });

  it('stops on the subscription limit and rewrites only what is left on resume', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const limited = fakeModel({
      fail: (call) =>
        call.prompt.includes('"lemma": "молот"')
          ? new Error("claude -p: You've hit your limit · resets 3am")
          : undefined,
    });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: limited.model })),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'subscription-limit' });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([]);

    const writer = fakeModel();
    const again = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: writer.model })),
    );

    expect(again).toMatchObject({ outcome: 'done', held: 2 });
    expect(rewrites(writer.calls).map(({ prompt }) => prompt.includes('"lemma": "молот"'))).toEqual(
      [true],
    );
  });

  it('finishes the current stage on Ctrl-C and resumes from the next', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    let stop = false;
    const pick: Picker = async (asked) => {
      const picked = await picker(asked);
      stop = true;
      return picked;
    };

    const result = await conveyWords(
      request(ports({ api, pick, source: sourcer, stopRequested: () => stop })),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'interrupted', held: 0 });
    expect(lists).toHaveLength(0);

    const again = await conveyWords(request(ports({ api, pick: picker, source: sourcer })));

    expect(again).toMatchObject({ outcome: 'done', run: RUN, held: 2 });
  });

  it('refuses a second conveyor on the machine', async () => {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(cacheDir, 'conveyor.lock'),
      JSON.stringify({ pid: process.pid, run: 'other' }),
    );
    const { api, calls } = fakeBackend();

    const result = await conveyWords(request(ports({ api })));

    expect(result).toMatchObject({ outcome: 'locked' });
    expect(calls).toEqual([]);
    expect(existsSync(reviewDir)).toBe(false);
  });

  it('takes over the lock of a conveyor that is no longer running', async () => {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(cacheDir, 'conveyor.lock'),
      JSON.stringify({ pid: 2 ** 22 + 7, run: 'old' }),
    );
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer }), { target: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(existsSync(join(cacheDir, 'conveyor.lock'))).toBe(false);
  });

  it('drops a Lemma whose СУМ-11 dump article only points at another before sourcing it', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const dump = (lemma: string) =>
      lemma === 'молот'
        ? '<div style="margin-left:1em"><font color="maroon"><b>МО́ЛОТ</b></font>, а, <i>ч.</i> Те саме, що <b>моло́ток</b>.</div>'
        : undefined;

    const result = await conveyWords(
      request(
        ports({ api, pick: picker, source: sourcer, prefilter: crossReferencePrefilter(dump) }),
        { target: 1 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(lists[0]).not.toContain('молот');
    expect(runSummary(join(reviewDir, RUN)).dropped).toContainEqual({
      chunk: 1,
      lemma: 'молот',
      stage: 'prefilter',
      reason:
        'cross-reference: the СУМ-11 dump article only points at another: «Те саме, що моло́ток.»',
    });
  });

  it('counts the run’s requests by page kind and its drops by stage and reason, prints and keeps them', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі', 'обух']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready', обух: 'ready' });
    const counted = countRequests(fakeFetch().fetch);
    const lines: string[] = [];

    await conveyWords(
      request(
        ports({
          api,
          pick: picker,
          source: sourcer,
          fetch: counted.fetch,
          requests: counted.counts,
          log: (line) => lines.push(line),
        }),
        { chunk: 4 },
      ),
    );

    const metrics = runMetrics(join(reviewDir, RUN));
    expect(metrics).toMatchObject({
      requestsByPage: { 'goroh Тлумачення': 3 },
      dropped: {
        'rewrite: no Category of the Edition fits it': 1,
        'source: no-entry: СУМ-11 has no article': 1,
      },
    });
    expect(lines).toContain('Requests: goroh Тлумачення 3');
    expect(lines).toContain(
      'Dropped: 2 (rewrite: no Category of the Edition fits it 1; source: no-entry: СУМ-11 has no article 1)',
    );
  });

  it('counts a ГРАК concordance as «ГРАК», beside the goroh pages (ADR 0196)', async () => {
    const counted = countRequests(() => Promise.resolve({ status: 200, body: '{}' }));

    await counted.fetch(
      'https://sketch.uacorpus.org/bonito/run.cgi/concordance?corpname=grac19a&format=json',
      { timeoutMs: 1 },
    );
    await counted.fetch(
      'https://goroh.pp.ua/%D0%A2%D0%BB%D1%83%D0%BC%D0%B0%D1%87%D0%B5%D0%BD%D0%BD%D1%8F/x',
      {
        timeoutMs: 1,
      },
    );

    expect(counted.counts()).toEqual({ ГРАК: 1, 'goroh Тлумачення': 1 });
  });

  it('stops the fix rounds when a round changes no draft', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });
    const calls: ModelCall[] = [];
    const stubborn: Model = {
      complete(call) {
        calls.push(call);
        const checked = checkAnswer(call);
        if (checked !== undefined) return Promise.resolve({ text: checked, usage: USAGE });
        // A rewrite with a cut the gate flags; the same answer to every fix, which changes nothing.
        return Promise.resolve({
          text: JSON.stringify({
            categoryId: 'household-crafts',
            primaryDefinition: CANDIDATES['ковадло']?.own,
            extraDefinitions: [],
            keptExamples: [0],
            ownExamples: ['Коваль поклав ковадло біля горна…'],
            etymology: null,
          }),
          usage: USAGE,
        });
      },
    };

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: stubborn }), { rounds: 3 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 0 });
    expect(rewrites(calls)).toHaveLength(2);
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      {
        chunk: 1,
        lemma: 'ковадло',
        stage: 'gate',
        reason:
          'fix round 1 changed nothing: examples: Example 1 has a «..» or «…» cut: «Коваль поклав ковадло біля горна…»',
      },
    ]);
  });

  it('drops an obvious Lemma before sourcing it, with the model’s reason', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const writer = fakeModel({ checks: { obvious: ['молот'] } });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: writer.model }), { target: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      { chunk: 1, lemma: 'молот', stage: 'obvious', reason: 'Це слово знає кожен.' },
    ]);
    expect(lists.join('\n')).not.toContain('молот');
    expect(rewrites(writer.calls).some(({ prompt }) => prompt.includes('"lemma": "молот"'))).toBe(
      false,
    );
  });

  it('picks again past the cross-references and obvious Lemmas until the chunk is full', async () => {
    const { api } = fakeBackend();
    const { picker, excluded } = fakePicker(['ковадло', 'молот', 'кліщі'], ['обух', 'горно']);
    const { sourcer, lists } = fakeSourcer({ ковадло: 'ready', обух: 'ready', горно: 'ready' });
    const writer = fakeModel({ checks: { obvious: ['кліщі'] } });
    const dump = (lemma: string) =>
      lemma === 'молот'
        ? '<div style="margin-left:1em"><font color="maroon"><b>МО́ЛОТ</b></font>, а, <i>ч.</i> Те саме, що <b>моло́ток</b>.</div>'
        : undefined;

    await conveyWords(
      request(
        ports({
          api,
          pick: picker,
          source: sourcer,
          model: writer.model,
          prefilter: crossReferencePrefilter(dump),
        }),
        { target: 3 },
      ),
    );

    expect(excluded[1]).toEqual(['ковадло', 'кліщі', 'молот'].toSorted());
    expect(
      lists[0]
        ?.split('\n')
        .filter(Boolean)
        .map((line) => line.split(' ')[0]),
    ).toEqual(['ковадло', 'обух', 'горно']);
  });

  it('resumes a pick stopped by a failed obvious check without writing its round', async () => {
    const { api } = fakeBackend();
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const failing = fakeModel({
      fail: (call) =>
        call.system === OBVIOUS_SYSTEM ? new Error('the subscription is busy') : undefined,
    });

    const stopped = await conveyWords(
      request(
        ports({
          api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: sourcer,
          model: failing.model,
        }),
        { target: 1 },
      ),
    );
    expect(stopped).toMatchObject({ outcome: 'stopped' });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([]);

    const { picker, excluded } = fakePicker(['ковадло', 'молот']);
    const resumed = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer }), { target: 1 }),
    );

    expect(resumed).toMatchObject({ outcome: 'done', held: 2 });
    expect(excluded[0]).toEqual([]);
  });

  it('sends an Example in another sense to a fix round, which rewrites it', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });
    let fixed = false;
    const writer = fakeModel({
      checks: { offSense: (_lemma, example) => !fixed && example.startsWith('Коваль поклав') },
    });
    const model: Model = {
      async complete(call) {
        const answer = await writer.model.complete(call);
        if (!call.prompt.includes('sense: Example')) return answer;
        fixed = true;
        const text = JSON.stringify({
          changes: { ownExamples: ['Коваль бʼє молотом по ковадлу.'] },
        });
        return { ...answer, text };
      },
    };

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model }), { target: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    const fixes = rewrites(writer.calls).filter(({ prompt }) => prompt.includes('sense: Example'));
    expect(fixes).toHaveLength(1);
    expect(fixes[0]?.prompt).toContain('«Коваль поклав ковадло біля горна.»');
  });

  it('rewrites the fix drafts of a gate round that also drops a Lemma', async () => {
    const { api, held } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'весло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', весло: 'ready' });
    let fixed = false;
    const writer = fakeModel({
      checks: { offSense: (_lemma, example) => !fixed && example.startsWith('Коваль поклав') },
    });
    const model: Model = {
      async complete(call) {
        const answer = await writer.model.complete(call);
        if (!call.prompt.includes('sense: Example')) return answer;
        fixed = true;
        const text = JSON.stringify({
          changes: { ownExamples: ['Коваль бʼє молотом по ковадлу.'] },
        });
        return { ...answer, text };
      },
    };

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model }), { target: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(held.map(({ lemma }) => lemma)).toEqual(['ковадло']);
  });

  it('drops a Word whose Example stays in another sense after the fix rounds', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });
    const writer = fakeModel({ checks: { offSense: (lemma) => lemma === 'ковадло' } });

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: writer.model }), { rounds: 1 }),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 0 });
    const { dropped } = runSummary(join(reviewDir, RUN));
    expect(dropped.map(({ lemma, stage }) => ({ lemma, stage }))).toEqual([
      { lemma: 'ковадло', stage: 'gate' },
    ]);
    expect(dropped[0]?.reason).toContain(
      'sense: Example 1 shows a sense none of the Definitions gives',
    );
  });

  it('stops when a check answers outside its schema, and checks again on resume', async () => {
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready' });
    const writer = fakeModel();
    const broken: Model = {
      complete(call) {
        if (call.system === SENSE_SYSTEM)
          return Promise.resolve({ text: '{"examples": 3}', usage: USAGE });
        return writer.model.complete(call);
      },
    };

    const result = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: broken })),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'tool' });
    expect(result.outcome === 'stopped' && result.message).toMatch(
      /^sense: the answer breaks its schema/u,
    );

    const again = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, model: writer.model })),
    );

    expect(again).toMatchObject({ outcome: 'done', held: 1 });
  });

  it('ends when no candidates are left', async () => {
    const { api } = fakeBackend();

    const result = await conveyWords(request(ports({ api, pick: fakePicker().picker })));

    expect(result).toMatchObject({ outcome: 'done', reason: 'no-candidates', held: 0 });
  });
});

const MINUTE = 60_000;

/** A clock the fakes move on: the sourcer, the model and the backend take time only when told to. */
function testClock() {
  let now = NOW;
  return {
    clock: {
      now: () => now,
      sleep: (ms: number) => {
        now += ms;
        return Promise.resolve();
      },
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** A sourcing run that takes `minutes` and asks the network `network` times and backs off `backoffs` times per Lemma. */
function costly(
  sourcer: Sourcer,
  advance: (ms: number) => void,
  { minutes, network, backoffs }: { minutes: number; network: number; backoffs: number },
): Sourcer {
  return async (input) => {
    advance(minutes * MINUTE);
    const result = await sourcer(input);
    if (!result.ok) return result;
    const lemmas = result.report.lemmas.length;
    return {
      ...result,
      report: {
        ...result.report,
        requests: {
          network: network * lemmas,
          cached: 1,
          backoffs: backoffs * lemmas,
          unreachable: {},
        },
      },
    };
  };
}

/** The model, one minute per call. */
function slowModel(model: Model, advance: (ms: number) => void): Model {
  return {
    complete(call) {
      advance(MINUTE);
      return model.complete(call);
    },
  };
}

/** Tokens of `count` calls of the fake model. */
function tokens(count: number) {
  return {
    calls: count,
    input: USAGE.input * count,
    output: USAGE.output * count,
    cacheRead: USAGE.cacheRead * count,
    cacheWrite: USAGE.cacheWrite * count,
  };
}

/** The fake model's calls by the pass that made them. */
function passes(calls: readonly ModelCall[]) {
  const obvious = calls.filter(({ system }) => system === OBVIOUS_SYSTEM).length;
  const sense = calls.filter(({ system }) => system === SENSE_SYSTEM).length;
  return { obvious, sense, rewrite: rewrites(calls).length };
}

describe('the Word conveyor’s run metrics', () => {
  it('counts each stage, its requests, tokens and time, and the run’s yield and rates', async () => {
    const tick = testClock();
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'молот', 'обух', 'кліщі']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready', обух: 'ready' });
    const writer = fakeModel();

    const result = await conveyWords(
      request(
        ports({
          api,
          clock: tick.clock,
          pick: picker,
          source: costly(sourcer, tick.advance, { minutes: 20, network: 11, backoffs: 1 }),
          model: slowModel(writer.model, tick.advance),
        }),
        { chunk: 4 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 2 });
    const made = passes(writer.calls);
    expect(made.obvious).toBeGreaterThan(0);
    expect(made.rewrite).toBe(3);
    expect(made.sense).toBeGreaterThan(0);
    const calls = made.obvious + made.rewrite + made.sense;
    const metrics = runMetrics(join(reviewDir, RUN));
    const chunk = {
      picked: 4,
      prefilter: 0,
      obvious: 0,
      sourced: { lemmas: 4, ready: 3, incomplete: 0, failed: 1 },
      // 11 per Lemma from source:words, and verify's three pages.
      requests: { network: 47, cached: 1, backoffs: 4 },
      model: {
        obvious: tokens(made.obvious),
        rewrite: tokens(made.rewrite),
        sense: tokens(made.sense),
        fix: tokens(0),
      },
      verdicts: {
        sourced: { pass: 3, fix: 0, drop: 0, flags: {} },
        rewritten: { pass: 2, fix: 0, drop: 0, flags: {} },
      },
      fixRounds: 0,
      held: 2,
      dropped: {
        'rewrite: no Category of the Edition fits it': 1,
        'source: no-entry: СУМ-11 has no article': 1,
      },
      stageMs: {
        picked: made.obvious * MINUTE,
        sourced: 20 * MINUTE,
        verified: 0,
        rewritten: made.rewrite * MINUTE,
        gated: made.sense * MINUTE,
        added: 0,
      },
    };
    expect(metrics).toMatchObject({
      run: RUN,
      editionId: 'uk',
      target: 2,
      ended: 'target',
      ...chunk,
      chunks: { '1': chunk },
      wallMs: (20 + calls) * MINUTE,
      rates: {
        yieldPercent: 50,
        readyPercent: 75,
        requestsPerReady: 15.7,
        requestsPerHeld: 23.5,
        tokensPerHeld: (calls * 1020) / 2,
        fixRoundsPerDraft: 0,
        heldPerHour: Math.round((2 / ((20 + calls) / 60)) * 10) / 10,
      },
    });
  });

  it('prints one line per chunk: picked → ready → held, requests, tokens and minutes', async () => {
    const tick = testClock();
    const { api } = fakeBackend();
    const { picker } = fakePicker(['ковадло', 'кліщі'], ['молот', 'обценьки']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const writer = fakeModel();
    const lines: string[] = [];

    await conveyWords(
      request(
        ports({
          api,
          clock: tick.clock,
          pick: picker,
          source: costly(sourcer, tick.advance, { minutes: 9, network: 30, backoffs: 0 }),
          model: writer.model,
          log: (line) => lines.push(line),
        }),
        { chunk: 2 },
      ),
    );

    const summaries = lines.filter((line) => line.includes(' held, '));
    // The fake clock is one for both lanes: chunk 1's model step also counts chunk 2's sourcing.
    expect(summaries).toEqual([
      expect.stringMatching(/^chunk 1: 2 → 1 ready → 1 held, 61 req, \d+(\.\d)?k tok, \d+ min$/u),
      expect.stringMatching(/^chunk 2: 2 → 1 ready → 1 held, 61 req, \d+(\.\d)?k tok, 9 min$/u),
    ]);
  });

  it('writes metrics.json in the run folder and one history.tsv row per finished run', async () => {
    const first = fakeBackend();
    await conveyWords(
      request(
        ports({
          api: first.api,
          pick: fakePicker(['ковадло', 'кліщі']).picker,
          source: fakeSourcer({ ковадло: 'ready' }).sourcer,
        }),
        { target: 1, chunk: 2 },
      ),
    );
    const later = testClock();
    later.advance(60 * MINUTE);
    await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          clock: later.clock,
          pick: fakePicker(['молот']).picker,
          source: fakeSourcer({ молот: 'ready' }).sourcer,
        }),
        { target: 1, chunk: 1 },
      ),
    );

    const saved: unknown = JSON.parse(readFileSync(join(reviewDir, RUN, 'metrics.json'), 'utf8'));
    expect(saved).toEqual(runMetrics(join(reviewDir, RUN)));
    const [header, ...rows] = readFileSync(join(reviewDir, 'history.tsv'), 'utf8')
      .split('\n')
      .filter((row) => row !== '')
      .map((row) => row.split('\t'));
    expect(header?.slice(0, 4)).toEqual(['run', 'edition', 'target', 'ended']);
    expect(rows.map((row) => row.slice(0, 4))).toEqual([
      [RUN, 'uk', '1', 'target'],
      ['20261210-2230', 'uk', '1', 'target'],
    ]);
    expect(rows.every((row) => row.length === header?.length)).toBe(true);
    const column = (name: string) => header?.indexOf(name) ?? -1;
    expect(rows.map((row) => [row[column('picked')], row[column('held')]])).toEqual([
      ['2', '1'],
      ['1', '1'],
    ]);
  });

  it('writes no history row for a run that stopped', async () => {
    const { api } = fakeBackend({ create: () => new Error('connection reset') });

    const result = await conveyWords(
      request(
        ports({
          api,
          pick: fakePicker(['ковадло']).picker,
          source: fakeSourcer({ ковадло: 'ready' }).sourcer,
        }),
        { target: 1, chunk: 1 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'stopped' });
    expect(existsSync(join(reviewDir, RUN, 'metrics.json'))).toBe(true);
    expect(existsSync(join(reviewDir, 'history.tsv'))).toBe(false);
  });

  it('counts nothing twice when a stopped run resumes', async () => {
    const tick = testClock();
    const first = fakeBackend({
      // The server keeps the second record, then the answer is lost.
      create: (_input, count) => (count === 2 ? new Error('connection reset') : undefined),
    });
    const { picker } = fakePicker(['ковадло', 'молот', 'кліщі']);
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const writer = fakeModel();
    const session = () =>
      conveyWords(
        request(
          ports({
            api: first.api,
            clock: tick.clock,
            pick: picker,
            source: costly(sourcer, tick.advance, { minutes: 10, network: 11, backoffs: 0 }),
            model: writer.model,
          }),
        ),
      );

    expect(await session()).toMatchObject({ outcome: 'stopped', held: 1 });
    tick.advance(30 * MINUTE);
    expect(await session()).toMatchObject({ outcome: 'done', held: 2 });

    const made = passes(writer.calls);
    expect(runMetrics(join(reviewDir, RUN))).toMatchObject({
      picked: 3,
      sourced: { lemmas: 3, ready: 2, incomplete: 0, failed: 1 },
      requests: { network: 35, cached: 1, backoffs: 0 },
      model: {
        obvious: tokens(made.obvious),
        rewrite: tokens(made.rewrite),
        sense: tokens(made.sense),
      },
      verdicts: { sourced: { pass: 2 }, rewritten: { pass: 2 } },
      held: 2,
      stageMs: { sourced: 10 * MINUTE },
      // The two sessions, not the half hour between them.
      wallMs: 10 * MINUTE,
    });
    const rows = readFileSync(join(reviewDir, 'history.tsv'), 'utf8').trimEnd().split('\n');
    expect(rows).toHaveLength(2);
  });
});

describe('the Word conveyor’s log', () => {
  async function logged(made: {
    p: Partial<ConveyorPorts> & Pick<ConveyorPorts, 'api'>;
    r?: Partial<ConveyorRequest>;
  }) {
    const lines: string[] = [];
    const result = await conveyWords(
      request(ports({ ...made.p, log: (line) => lines.push(line) }), made.r),
    );
    return { lines, result };
  }

  it('logs every stage and the refused token, then how to resume', async () => {
    expect(
      await logged({
        p: {
          api: backend(
            {
              batches: () => ({ batches: [] }),
              openBatch: () => {
                throw refused('UNAUTHORIZED', 401);
              },
            },
            { content: { snapshot: () => SNAPSHOT } },
          ).api,
          pick: fakePicker(['ковадло']).picker,
          source: fakeSourcer({ ковадло: 'ready' }).sourcer,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 1: 0 cross-reference(s), 0 obvious',
        'chunk 1: 1 clean candidate(s) to source',
        'chunk 1: sourced 1 ready draft(s) of 1 Lemma(s)',
        'chunk 1: verified: 1 pass, 0 drop',
        'chunk 1: rewritten 1 of 1',
        'chunk 1: gate 1: 1 pass, 0 fix, 0 drop',
        'Stopped: the API refused the Агент token (batch: UNAUTHORIZED: Unauthorized): set SLOVO_AGENT_TOKEN in ~/projects/SLOVO/.env',
        'Resume with: pnpm content conveyor words --edition uk --target 2',
        'Requests: none',
        'Dropped: 0',
      ],
      result: {
        outcome: 'stopped',
        run: '20261210-2130',
        reason: 'unauthorized',
        held: 0,
        message:
          'the API refused the Агент token (batch: UNAUTHORIZED: Unauthorized): set SLOVO_AGENT_TOKEN in ~/projects/SLOVO/.env',
        resume: 'pnpm content conveyor words --edition uk --target 2',
      },
    });
  });

  it('logs the failed fetches of a chunk and how to resume', async () => {
    expect(
      await logged({
        p: {
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот', 'кліщі']).picker,
          source: fakeSourcer({ ковадло: 'fetch-failed', молот: 'fetch-failed', кліщі: 'ready' })
            .sourcer,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 3: 0 cross-reference(s), 0 obvious',
        'chunk 1: 3 clean candidate(s) to source',
        'Stopped: goroh failed for 2 of 3 Lemmas of chunk 1; the chunk is sourced again, from the cache, on resume',
        'Resume with: pnpm content conveyor words --edition uk --target 2',
        'Requests: none',
        'Dropped: 0',
      ],
      result: {
        outcome: 'stopped',
        run: '20261210-2130',
        reason: 'fetch-failed',
        held: 0,
        message:
          'goroh failed for 2 of 3 Lemmas of chunk 1; the chunk is sourced again, from the cache, on resume',
        resume: 'pnpm content conveyor words --edition uk --target 2',
      },
    });
  });

  it('logs the subscription limit and how to resume', async () => {
    expect(
      await logged({
        p: {
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          model: fakeModel({
            fail: (c) =>
              c.prompt.includes('"lemma": "молот"')
                ? new Error("claude -p: You've hit your limit · resets 3am")
                : undefined,
          }).model,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 2: 0 cross-reference(s), 0 obvious',
        'chunk 1: 2 clean candidate(s) to source',
        'chunk 1: sourced 2 ready draft(s) of 2 Lemma(s)',
        'chunk 1: verified: 2 pass, 0 drop',
        "Stopped: the subscription limit is reached (claude -p: You've hit your limit · resets 3am); resume once it resets",
        'Resume with: pnpm content conveyor words --edition uk --target 2',
        'Requests: none',
        'Dropped: 0',
      ],
      result: {
        outcome: 'stopped',
        run: '20261210-2130',
        reason: 'subscription-limit',
        held: 0,
        message:
          "the subscription limit is reached (claude -p: You've hit your limit · resets 3am); resume once it resets",
        resume: 'pnpm content conveyor words --edition uk --target 2',
      },
    });
  });

  it('logs a failed model call as a drop and ends when no candidates are left', async () => {
    expect(
      await logged({
        p: {
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          model: fakeModel({
            fail: (c) => (c.prompt.includes('"lemma": "молот"') ? new Error('boom') : undefined),
          }).model,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 2: 0 cross-reference(s), 0 obvious',
        'chunk 1: 2 clean candidate(s) to source',
        'chunk 1: sourced 2 ready draft(s) of 2 Lemma(s)',
        'chunk 1: verified: 2 pass, 0 drop',
        'chunk 1: rewritten 1 of 2',
        'chunk 1: gate 1: 1 pass, 0 fix, 0 drop',
        'chunk 1: added 1 held Word(s) to batch 0b0a7c1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
        'chunk 1: 2 → 2 ready → 1 held, 2 req, 3.1k tok, 0 min',
        'No candidates left: 1 Word(s) held.',
        'Requests: none',
        'Dropped: 1 (rewrite: the model call failed: boom 1)',
      ],
      result: { outcome: 'done', run: '20261210-2130', reason: 'no-candidates', held: 1 },
    });
  });

  it('logs an empty run that finds no candidates', async () => {
    expect(await logged({ p: { api: fakeBackend().api } })).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'No candidates left: 0 Word(s) held.',
        'Requests: none',
        'Dropped: 0',
      ],
      result: { outcome: 'done', run: '20261210-2130', reason: 'no-candidates', held: 0 },
    });
  });

  it('logs a Ctrl-C after the pick and how to resume', async () => {
    let stop = false;
    const fp = fakePicker(['ковадло', 'молот']).picker;
    expect(
      await logged({
        p: {
          api: fakeBackend().api,
          pick: async (a) => {
            const x = await fp(a);
            stop = true;
            return x;
          },
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          stopRequested: () => stop,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 2: 0 cross-reference(s), 0 obvious',
        'Stopped: Ctrl-C: the current stage is finished',
        'Resume with: pnpm content conveyor words --edition uk --target 2',
        'Requests: none',
        'Dropped: 0',
      ],
      result: {
        outcome: 'stopped',
        run: '20261210-2130',
        reason: 'interrupted',
        held: 0,
        message: 'Ctrl-C: the current stage is finished',
        resume: 'pnpm content conveyor words --edition uk --target 2',
      },
    });
  });

  it('logs the reached target and the run’s requests by page kind', async () => {
    const counted = countRequests(fakeFetch().fetch);
    expect(
      await logged({
        p: {
          api: fakeBackend().api,
          fetch: counted.fetch,
          requests: counted.counts,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
        },
      }),
    ).toEqual({
      lines: [
        'Run 20261210-2130: target 2, 3 Lemmas per chunk',
        'chunk 1: picked 2: 0 cross-reference(s), 0 obvious',
        'chunk 1: 2 clean candidate(s) to source',
        'chunk 1: sourced 2 ready draft(s) of 2 Lemma(s)',
        'chunk 1: verified: 2 pass, 0 drop',
        'chunk 1: rewritten 2 of 2',
        'chunk 1: gate 1: 2 pass, 0 fix, 0 drop',
        'chunk 1: added 2 held Word(s) to batch 0b0a7c1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
        'chunk 1: 2 → 2 ready → 2 held, 2 req, 4.1k tok, 0 min',
        'Target reached: 2 Word(s) held in run 20261210-2130.',
        'Requests: goroh Тлумачення 2',
        'Dropped: 0',
      ],
      result: { outcome: 'done', run: '20261210-2130', reason: 'target', held: 2 },
    });
  });
});

describe('the Word conveyor’s runs, lock and ports', () => {
  it('opens a new run after one that ended, and resumes one that stopped', async () => {
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);
    const first = await conveyWords(request(ports({ api: fakeBackend().api, log })));
    const second = await conveyWords(request(ports({ api: fakeBackend().api, log })));
    const third = await conveyWords(request(ports({ api: fakeBackend().api, log })));

    expect([first, second, third].map((result) => result.outcome === 'done' && result.run)).toEqual(
      [RUN, `${RUN}-2`, `${RUN}-3`],
    );
    const state = readFileSync(join(reviewDir, RUN, 'state.jsonl'), 'utf8')
      .trim()
      .split('\n');
    expect(JSON.parse(state.at(-2) ?? '')).toMatchObject({
      kind: 'end',
      reason: 'no-candidates',
      held: 0,
    });
    expect(JSON.parse(state[0] ?? '')).toMatchObject({
      kind: 'run',
      run: RUN,
      editionId: 'uk',
      target: 2,
      chunk: 3,
      rounds: 2,
      pos: null,
      rarity: null,
    });

    let stop = false;
    const picker = fakePicker(['ковадло'], ['молот']).picker;
    const pick: Picker = async (asked) => {
      const picked = await picker(asked);
      stop = true;
      return picked;
    };
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    const api = fakeBackend().api;
    await conveyWords(request(ports({ api, pick, source: sourcer, stopRequested: () => stop })));
    lines.length = 0;
    const resumed = await conveyWords(
      request(ports({ api, pick: picker, source: sourcer, log }), { target: 1 }),
    );

    expect(resumed).toMatchObject({ outcome: 'done', run: `${RUN}-4`, reason: 'target' });
    expect(lines[0]).toBe(`Resuming run ${RUN}-4`);
    const ended = readFileSync(join(reviewDir, `${RUN}-4`, 'state.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(ended.find(({ kind }) => kind === 'end')).toMatchObject({ reason: 'target', held: 2 });
  });

  it('writes its pid to the lock while it runs and says who holds a lock it cannot take', async () => {
    const lockFile = join(cacheDir, 'conveyor.lock');
    let lock: unknown;
    const pick: Picker = (asked) => {
      lock = JSON.parse(readFileSync(lockFile, 'utf8'));
      return fakePicker().picker(asked);
    };

    await conveyWords(request(ports({ api: fakeBackend().api, pick })));

    expect(lock).toEqual({ pid: process.pid, at: new Date(NOW).toISOString() });
    expect(existsSync(lockFile)).toBe(false);

    writeFileSync(lockFile, JSON.stringify({ pid: process.pid }));
    expect(await conveyWords(request(ports({ api: fakeBackend().api })))).toEqual({
      outcome: 'locked',
      message: `another conveyor runs on this machine (pid ${String(process.pid)}); one at a time. A stale lock is ${lockFile}`,
    });
  });

  it('takes over a lock that names no process', async () => {
    mkdirSync(cacheDir, { recursive: true });
    const lockFile = join(cacheDir, 'conveyor.lock');
    for (const content of ['not json', JSON.stringify({ pid: 'me' }), 'null', '{}']) {
      writeFileSync(lockFile, content);
      const result = await conveyWords(request(ports({ api: fakeBackend().api })));
      expect(result.outcome).toBe('done');
    }
  });

  it('stops on any other API failure with its line', async () => {
    const { api } = backend(
      {
        batches: () => ({ batches: [] }),
        openBatch: () => {
          throw refused('INTERNAL_SERVER_ERROR', 500);
        },
      },
      { content: { snapshot: () => SNAPSHOT } },
    );
    const result = await conveyWords(
      request(
        ports({
          api,
          pick: fakePicker(['ковадло']).picker,
          source: fakeSourcer({ ковадло: 'ready' }).sourcer,
        }),
      ),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'api' });
    expect(result.outcome === 'stopped' && result.message).toMatch(/^the API failed: batch: /);
  });

  it('calls the model no more once a call meets the subscription limit', async () => {
    const limited = fakeModel({
      fail: (call) =>
        call.prompt.includes('"lemma": "ковадло"') ? new Error('usage limit reached') : undefined,
    });

    const result = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          model: limited.model,
        }),
      ),
    );

    expect(result).toMatchObject({
      outcome: 'stopped',
      reason: 'subscription-limit',
      message: 'the subscription limit is reached (usage limit reached); resume once it resets',
    });
    expect(rewrites(limited.calls)).toHaveLength(1);
  });

  it('waits for the sourcing beside a model step that stops', async () => {
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready' });
    let sourced = 0;
    const slow: Sourcer = async (asked) => {
      const result = await sourcer(asked);
      await new Promise((resolve) => setTimeout(resolve, sourced === 0 ? 0 : 100));
      sourced += 1;
      return result;
    };
    const writer = fakeModel({
      fail: ({ system }) =>
        system === OBVIOUS_SYSTEM || system === SENSE_SYSTEM
          ? undefined
          : new Error('usage limit reached'),
    });
    const limited: Model = {
      complete: async (call) => {
        if (call.system !== OBVIOUS_SYSTEM) await new Promise((resolve) => setTimeout(resolve, 30));
        return writer.model.complete(call);
      },
    };

    const result = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло'], ['молот']).picker,
          source: slow,
          model: limited,
        }),
        { chunk: 1 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'stopped', reason: 'subscription-limit' });
    expect(sourced).toBe(2);
  });
});

describe('the request counter and the cross-reference pre-filter', () => {
  it('counts goroh sections, other hosts and unreadable URLs apart', async () => {
    const counted = countRequests(() => Promise.resolve({ status: 200, body: '' }));
    for (const url of [
      'https://goroh.pp.ua/',
      'https://example.org/a',
      'https://example.org/b',
      'not a url',
      'https://goroh.pp.ua/%D0%A1%D0%BB%D0%BE%D0%B2%D0%BE/x',
    ]) {
      await counted.fetch(url, { timeoutMs: 1 });
    }

    expect(counted.counts()).toEqual({
      'goroh ': 1,
      'example.org': 2,
      unknown: 1,
      'goroh Слово': 1,
    });
  });

  it('prints the requests by count, then by name', async () => {
    const lines: string[] = [];
    await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          requests: () => ({ b: 1, a: 1, c: 3 }),
          log: (line) => lines.push(line),
        }),
      ),
    );

    expect(lines).toContain('Requests: c 3, a 1, b 1');
  });

  it('keeps every Lemma the dump does not send elsewhere, in order', async () => {
    const prefilter = crossReferencePrefilter((lemma) =>
      lemma === 'молот'
        ? '<div style="margin-left:1em"><font color="maroon"><b>МО́ЛОТ</b></font>, а, <i>ч.</i> Те саме, що <b>моло́ток</b>.</div>'
        : undefined,
    );
    const lines = ['ковадло', 'молот', 'кліщі'].map((lemma) => ({ lemma, line: `${lemma} ? 3` }));

    const { kept, dropped } = await prefilter(lines);

    expect(kept).toEqual([lines[0], lines[2]]);
    expect(dropped).toEqual([
      {
        lemma: 'молот',
        reason:
          'cross-reference: the СУМ-11 dump article only points at another: «Те саме, що моло́ток.»',
      },
    ]);
    expect(await noPrefilter(lines)).toEqual({ kept: lines, dropped: [] });
  });
});

describe('the Word conveyor’s state journal', () => {
  it('records every pick round, stage, verdict, drop and pass with its tokens', async () => {
    const { api } = fakeBackend();
    const picker = fakePicker(['ковадло', 'обух', 'весло', 'кліщі', 'молот'], [' шило', 'долото']);
    const { sourcer } = fakeSourcer({
      ковадло: 'ready',
      обух: 'ready',
      весло: 'ready',
      молот: 'ready',
    });
    let fixed = false;
    const writer = fakeModel({
      checks: {
        obvious: ['кліщі'],
        offSense: (_lemma, example) => !fixed && example.startsWith('Коваль поклав ковадло'),
      },
    });
    const model: Model = {
      async complete(call) {
        const answer = await writer.model.complete(call);
        const usage = { input: 900, output: 120, cacheRead: 30, cacheWrite: 7 };
        if (!call.prompt.includes('sense: Example')) return { ...answer, usage };
        fixed = true;
        const text = JSON.stringify({
          changes: { ownExamples: ['Коваль бʼє молотом по ковадлу.'] },
        });
        return { text, usage };
      },
    };
    const dump = (lemma: string) =>
      lemma === 'молот'
        ? '<div style="margin-left:1em"><font color="maroon"><b>МО́ЛОТ</b></font>, а, <i>ч.</i> Те саме, що <b>моло́ток</b>.</div>'
        : undefined;
    const lines: string[] = [];
    const asked: unknown[] = [];
    const pick: Picker = (a) => {
      asked.push({ ...a, exclude: [...a.exclude], snapshot: undefined });
      return picker.picker(a);
    };
    const result = await conveyWords(
      request(
        ports({
          api,
          pick,
          source: sourcer,
          model,
          prefilter: crossReferencePrefilter(dump),
          log: (l) => lines.push(l),
        }),
        { target: 1, chunk: 5, pos: 'noun', rarity: '3' },
      ),
    );
    const state = readFileSync(join(reviewDir, RUN, 'state.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter(({ kind }) => kind !== 'metrics')
      .map(({ at: _at, ...line }) => line);

    expect(result).toEqual({ outcome: 'done', run: '20261210-2130', reason: 'target', held: 1 });
    expect(asked).toEqual([
      { count: 5, pos: 'noun', rarity: '3', exclude: [] },
      {
        count: 2,
        pos: 'noun',
        rarity: '3',
        exclude: ['ковадло', 'обух', 'весло', 'кліщі', 'молот'],
      },
    ]);
    expect(lines).toEqual([
      'Run 20261210-2130: target 1, 5 Lemmas per chunk',
      'chunk 1: picked 5: 1 cross-reference(s), 1 obvious',
      'chunk 1: picked 2: 0 cross-reference(s), 0 obvious',
      'chunk 1: 5 clean candidate(s) to source',
      'chunk 1: sourced 3 ready draft(s) of 5 Lemma(s)',
      'chunk 1: verified: 3 pass, 0 drop',
      'chunk 1: rewritten 2 of 3',
      'chunk 1: sense 1: 1 fix',
      'chunk 1: gate 1: 0 pass, 1 fix, 1 drop',
      'chunk 1: gate 2: 1 pass, 0 fix, 0 drop',
      'chunk 1: added 1 held Word(s) to batch 0b0a7c1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
      'chunk 1: 7 → 3 ready → 1 held, 3 req, 8.5k tok, 0 min',
      'Target reached: 1 Word(s) held in run 20261210-2130.',
      'Requests: none',
      'Dropped: 6 (source: no-entry: СУМ-11 has no article 2; gate: вже є: <id> 1; obvious: Це слово знає кожен 1; prefilter: cross-reference: the СУМ-11 dump article only points at another 1; rewrite: no Category of the Edition fits it 1)',
    ]);
    expect(state).toEqual([
      {
        kind: 'run',
        run: '20261210-2130',
        editionId: 'uk',
        target: 1,
        chunk: 5,
        rounds: 2,
        pos: 'noun',
        rarity: '3',
      },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'obvious',
        calls: 1,
        input: 900,
        output: 120,
        cacheRead: 30,
        cacheWrite: 7,
      },
      { kind: 'picked', chunk: 1, lemma: 'ковадло', line: 'ковадло ? 3 # noun, Zipf 0' },
      { kind: 'picked', chunk: 1, lemma: 'обух', line: 'обух ? 3 # noun, Zipf 0' },
      { kind: 'picked', chunk: 1, lemma: 'весло', line: 'весло ? 3 # noun, Zipf 0' },
      { kind: 'picked', chunk: 1, lemma: 'кліщі', line: 'кліщі ? 3 # noun, Zipf 0' },
      { kind: 'picked', chunk: 1, lemma: 'молот', line: 'молот ? 3 # noun, Zipf 0' },
      {
        kind: 'dropped',
        chunk: 1,
        lemma: 'молот',
        stage: 'prefilter',
        reason:
          'cross-reference: the СУМ-11 dump article only points at another: «Те саме, що моло́ток.»',
      },
      {
        kind: 'dropped',
        chunk: 1,
        lemma: 'кліщі',
        stage: 'obvious',
        reason: 'Це слово знає кожен.',
      },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'obvious',
        calls: 1,
        input: 900,
        output: 120,
        cacheRead: 30,
        cacheWrite: 7,
      },
      { kind: 'picked', chunk: 1, lemma: 'шило', line: ' шило ? 3 # noun, Zipf 0' },
      { kind: 'picked', chunk: 1, lemma: 'долото', line: 'долото ? 3 # noun, Zipf 0' },
      { kind: 'stage', chunk: 1, stage: 'picked', ms: 0 },
      { kind: 'requests', chunk: 1, stage: 'source', network: 0, cached: 0, backoffs: 0 },
      { kind: 'sourcing', chunk: 1, lemmas: 5, ready: 3, incomplete: 0, failed: 2 },
      {
        kind: 'dropped',
        chunk: 1,
        lemma: 'шило',
        stage: 'source',
        reason: 'no-entry: СУМ-11 has no article',
      },
      {
        kind: 'dropped',
        chunk: 1,
        lemma: 'долото',
        stage: 'source',
        reason: 'no-entry: СУМ-11 has no article',
      },
      { kind: 'stage', chunk: 1, stage: 'sourced', ms: 0 },
      { kind: 'requests', chunk: 1, stage: 'verify', network: 3, cached: 0, backoffs: 0 },
      { kind: 'verdicts', chunk: 1, round: 0, pass: 3, fix: 0, drop: 0, flags: {} },
      { kind: 'stage', chunk: 1, stage: 'verified', ms: 0 },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'rewrite',
        calls: 3,
        input: 2700,
        output: 360,
        cacheRead: 90,
        cacheWrite: 21,
      },
      {
        kind: 'dropped',
        chunk: 1,
        lemma: 'обух',
        stage: 'rewrite',
        reason: 'no Category of the Edition fits it',
      },
      { kind: 'stage', chunk: 1, stage: 'rewritten', ms: 0 },
      { kind: 'dropped', chunk: 1, lemma: 'весло', stage: 'gate', reason: 'вже є: w_live08' },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'sense',
        calls: 1,
        input: 900,
        output: 120,
        cacheRead: 30,
        cacheWrite: 7,
      },
      {
        kind: 'verdicts',
        chunk: 1,
        round: 1,
        pass: 0,
        fix: 1,
        drop: 1,
        flags: {
          'fix: sense: Example N shows a sense none of the Definitions gives': 1,
          'drop: вже є: <id>': 1,
        },
      },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'fix',
        calls: 1,
        input: 900,
        output: 120,
        cacheRead: 30,
        cacheWrite: 7,
      },
      { kind: 'round', chunk: 1, round: 1 },
      {
        kind: 'usage',
        chunk: 1,
        pass: 'sense',
        calls: 1,
        input: 900,
        output: 120,
        cacheRead: 30,
        cacheWrite: 7,
      },
      { kind: 'verdicts', chunk: 1, round: 2, pass: 1, fix: 0, drop: 0, flags: {} },
      { kind: 'stage', chunk: 1, stage: 'gated', ms: 0 },
      { kind: 'batch', chunk: 1, batchId: '0b0a7c1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f' },
      { kind: 'added', chunk: 1, lemma: 'ковадло', file: 'w_src001.json', id: 'w_new001' },
      { kind: 'stage', chunk: 1, stage: 'added', ms: 0 },
      { kind: 'end', reason: 'target', held: 1 },
    ]);
  });
});

describe('the Word conveyor’s pick and sourcing edges', () => {
  it('shows the obvious check each Lemma’s part of speech and the start of its СУМ-11 article', async () => {
    const writer = fakeModel();
    const article = `<div><b>КОВА́ДЛО</b>, а, <i>с.</i>\n  Залізна   підставка. ${'Довго. '.repeat(40)}</div>`;

    await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          model: writer.model,
          sumArticle: (lemma) => (lemma === 'ковадло' ? article : undefined),
        }),
      ),
    );

    const prompt = writer.calls.find(({ system }) => system === OBVIOUS_SYSTEM)?.prompt ?? '';
    const text = `КОВА́ДЛО , а, с. Залізна підставка. ${'Довго. '.repeat(40)}`.slice(0, 160);
    expect(prompt).toContain(`\n1. ковадло — noun; СУМ-11: ${text}\n`);
    expect(prompt).toContain('\n2. молот — noun');
    expect(prompt).not.toContain('2. молот — noun;');
  });

  it('stops with the picker’s errors and with the sourcing run’s errors', async () => {
    const failingPick: Picker = () =>
      Promise.resolve({ ok: false, errors: ['no list', 'bad pos'] });
    const picked = await conveyWords(request(ports({ api: fakeBackend().api, pick: failingPick })));
    expect(picked).toMatchObject({
      outcome: 'stopped',
      reason: 'tool',
      message: 'no list; bad pos',
    });

    rmSync(workDir, { recursive: true, force: true });
    const failingSource: Sourcer = () =>
      Promise.resolve({ ok: false, errors: ['no list file', 'x'] });
    const sourced = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло']).picker,
          source: failingSource,
        }),
      ),
    );
    expect(sourced).toMatchObject({
      outcome: 'stopped',
      reason: 'tool',
      message: 'no list file; x',
    });
  });

  it('goes on when exactly half of a chunk fails to fetch', async () => {
    const result = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот', 'кліщі', 'обух']).picker,
          source: fakeSourcer({
            ковадло: 'ready',
            молот: 'ready',
            кліщі: 'fetch-failed',
            обух: 'fetch-failed',
          }).sourcer,
        }),
        { chunk: 4 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 2 });
  });

  it('drops an incomplete draft with its first issue, else its first flag, before the model step', async () => {
    const { sourcer } = fakeSourcer({ ковадло: 'ready', молот: 'ready', весло: 'ready' });
    const incomplete: Sourcer = async (asked) => {
      const result = await sourcer(asked);
      if (!result.ok) return result;
      const words = join(asked.outDir, 'words');
      const unready = (
        draft: (typeof result.report.lemmas)[number]['drafts'][number],
        issues: string[],
      ) => {
        const file = `incomplete/${draft.id}.json`;
        renameSync(join(words, draft.file), join(words, file));
        return { ...draft, file, ready: false, issues };
      };
      const lemmas = result.report.lemmas.map((lemma) => ({
        ...lemma,
        drafts: lemma.drafts.map((draft) =>
          lemma.lemma === 'ковадло'
            ? unready(draft, ['stress: none'])
            : lemma.lemma === 'весло'
              ? unready(draft, [])
              : draft,
        ),
      }));
      return { ...result, report: { ...result.report, lemmas } };
    };
    const writer = fakeModel();

    const result = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот', 'весло']).picker,
          source: incomplete,
          model: writer.model,
        }),
        { target: 1 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      { chunk: 1, lemma: 'ковадло', stage: 'source', reason: 'incomplete: stress: none' },
      { chunk: 1, lemma: 'весло', stage: 'source', reason: 'incomplete: assign one' },
    ]);
    expect(rewrites(writer.calls)).toHaveLength(1);
  });
});

describe('the Word conveyor’s last gate and add', () => {
  it('drops a draft still flagged once the fix rounds run out, with its first flag', async () => {
    const writer = fakeModel({ checks: { offSense: (lemma) => lemma === 'ковадло' } });

    const result = await conveyWords(
      request(
        ports({
          api: fakeBackend().api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          model: writer.model,
        }),
        { target: 1, rounds: 0 },
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', held: 1 });
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      {
        chunk: 1,
        lemma: 'ковадло',
        stage: 'gate',
        reason:
          'still flagged after 0 fix round(s): sense: Example 1 shows a sense none of the Definitions gives: «Біля кузні лежав ковадло.» (Інше значення.)',
      },
    ]);
    expect(rewrites(writer.calls)).toHaveLength(2);
  });

  it('drops a draft the API refuses or finds stale, and adds the rest', async () => {
    const lines: string[] = [];
    const { api, held } = fakeBackend({
      create: (_input, count) =>
        count === 1 ? refused('REFUSED', 400) : count === 2 ? refused('STALE', 409) : undefined,
    });

    const result = await conveyWords(
      request(
        ports({
          api,
          pick: fakePicker(['ковадло', 'молот']).picker,
          source: fakeSourcer({ ковадло: 'ready', молот: 'ready' }).sourcer,
          log: (line) => lines.push(line),
        }),
      ),
    );

    expect(result).toMatchObject({ outcome: 'done', reason: 'no-candidates', held: 0 });
    expect(held.map(({ lemma }) => lemma)).toEqual(['ковадло', 'молот']);
    expect(runSummary(join(reviewDir, RUN)).dropped).toEqual([
      { chunk: 1, lemma: 'ковадло', stage: 'add', reason: 'w_src001.json: REFUSED: REFUSED' },
      { chunk: 1, lemma: 'молот', stage: 'add', reason: 'w_src002.json: STALE: STALE' },
    ]);
    expect(lines).toContain(`chunk 1: added 0 held Word(s) to batch ${BATCH}`);
  });
});
