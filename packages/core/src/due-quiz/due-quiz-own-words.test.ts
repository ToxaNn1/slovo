import { describe, expect, it } from 'vitest';

import type { FeatureSwitch, SynonymRow, Word } from '@slovo/contracts';

import type { AnalyticsPort } from '../analytics/analytics';
import { learningWithOwnWords, openComposition, type OwnWordDraft } from '../index';
import { createMemoryContentPort } from '../testing';
import {
  analyticsInto,
  askedBy,
  fakeClock,
  settle,
  synonymRow,
  testEdition,
  word,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const nouns: readonly Word[] = Array.from({ length: 4 }, (_, index) => word(`w_n${String(index)}`));
const verbs: readonly Word[] = Array.from({ length: 4 }, (_, index) =>
  word(`w_v${String(index)}`, { partOfSpeech: 'verb' }),
);
const own: OwnWordDraft = {
  text: 'накастлик',
  meaning: 'Тумбочка біля ліжка.',
  partOfSpeech: 'noun',
};
const ON: readonly FeatureSwitch[] = ['knowledge', 'dueQuiz', 'ownWords', 'synonymRows'];

let seed = 0;

async function run({
  records,
  on,
  words = [...nouns, ...verbs],
  synonymRows = [],
  switches = ON,
  analytics,
}: {
  records: Map<string, string>;
  on: string;
  words?: readonly Word[];
  synonymRows?: readonly SynonymRow[];
  switches?: readonly FeatureSwitch[];
  analytics?: AnalyticsPort;
}) {
  return openComposition({
    content: createMemoryContentPort({ words, synonymRows }),
    edition: testEdition({ isFeatureEnabled: (feature) => switches.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock(`${on}T09:00:00+03:00`).clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
    ...(analytics === undefined ? {} : { analytics: analyticsInto(analytics) }),
  });
}

/** The records of a reader who wrote `drafts` down on 1 May, so their Review is due on 2 May. */
async function wrote(...drafts: readonly OwnWordDraft[]) {
  const records = new Map<string, string>();
  const app = await run({ records, on: '2026-05-01' });
  for (const draft of drafts) {
    if (!(await app.ownWords.add(draft)).ok) throw new Error('refused');
  }
  return records;
}

const definitionsOf = (words: readonly Word[]) => words.map((each) => each.primaryDefinition);

describe('Own Words in the Due Quiz', () => {
  it('asks a due Own Word with two meanings of Words of its part of speech', async () => {
    const app = await run({ records: await wrote(own), on: '2026-05-02' });

    const [question, ...more] = await askedBy(app);

    expect(more).toEqual([]);
    if (question?.kind !== 'ownWord') throw new Error('No Own Word was asked.');
    expect(app.dueQuiz.state).toMatchObject({ kind: 'asked', questions: [question] });
    expect(question.text).toBe('накастлик');
    expect(question.meanings).toHaveLength(3);
    expect(question.meanings[question.right]).toBe(own.meaning);
    const wrong = question.meanings.filter((_, place) => place !== question.right);
    expect(definitionsOf(nouns)).toEqual(expect.arrayContaining(wrong));
    expect(new Set(wrong).size).toBe(2);
  });

  it('takes the wrong meanings of «Інше» from Words of any part of speech', async () => {
    const records = await wrote({ ...own, partOfSpeech: 'other' });
    const words = [word('w_a'), word('w_b', { partOfSpeech: 'verb' })];
    const [question] = await askedBy(await run({ records, on: '2026-05-02', words }));

    expect(question?.meanings).toEqual(expect.arrayContaining(definitionsOf(words)));
  });

  it.each<[string, Word, readonly SynonymRow[]]>([
    ['names it among its synonyms', word('w_x', { synonyms: ['накастлик'] }), []],
    ['is named by its meaning', word('w_x', { lemma: 'тумбочка' }), []],
    ['is the same word', word('w_x', { lemma: 'накастлик' }), []],
    ['has the same meaning', word('w_x', { primaryDefinition: 'тумбочка біля ліжка.' }), []],
    [
      'shares a Synonym Row with it',
      word('w_x', { lemma: 'столик' }),
      [
        synonymRow('sr_1', {
          dominant: { text: 'накастлик', stress: [1] },
          members: [{ text: 'столик', stress: [2] }],
        }),
      ],
    ],
  ])('never offers the meaning of a Word that %s', async (_, near, synonymRows) => {
    const records = await wrote(own);
    const far = nouns.slice(0, 2);
    const asked = await askedBy(
      await run({ records, on: '2026-05-02', words: [near, ...far], synonymRows }),
    );
    const tooFew = await askedBy(
      await run({ records, on: '2026-05-02', words: [near, ...far.slice(1)], synonymRows }),
    );

    expect(asked).toHaveLength(1);
    expect(asked[0]?.meanings).toEqual(expect.arrayContaining(definitionsOf(far)));
    expect(tooFew).toEqual([]);
  });

  it('marks the Own Word by the pick, once, and tells Analytics nothing of it', async () => {
    const events: string[] = [];
    const second = { ...own, text: 'бамбетель', meaning: 'Лава.' };
    const app = await run({
      records: await wrote(own, second),
      on: '2026-05-02',
      analytics: { track: (event) => void events.push(event), stop: () => undefined },
    });
    const [first, other] = await askedBy(app);
    if (first === undefined || other === undefined) throw new Error('Two were due.');

    for (const [question, option] of [
      [first, first.right],
      [first, (first.right + 1) % 3],
      [other, (other.right + 1) % 3],
    ] as const) {
      app.dueQuiz.pick(question, option);
      await app.dueQuiz.keepPicks();
    }
    await settle();

    const shown = new Map(app.ownWords.list.map((each) => [each.text, each.shown]));
    if (first.kind !== 'ownWord' || other.kind !== 'ownWord') throw new Error('Own Words only.');
    expect(shown.get(first.text)).toBe('known');
    expect(shown.get(other.text)).toBe('unknown');
    expect(await askedBy(app)).toEqual([]);
    expect(events).not.toContain('pickAnswered');
  });

  it('asks none with `ownWords` or `knowledge` off', async () => {
    const records = await wrote(own);
    for (const off of ['ownWords', 'knowledge']) {
      const app = await run({
        records,
        on: '2026-05-02',
        switches: ON.filter((each) => each !== off),
      });
      expect(await askedBy(app)).toEqual([]);
    }
  });
});

describe('the «Вчу» list with Own Words', () => {
  it('holds Entries and Own Words by the next Review, and no Learned Own Word', async () => {
    const records = await wrote(own);
    const app = await run({ records, on: '2026-05-02' });
    await app.knowledge.set('w_n1', 'unknown');
    await app.ownWords.add({ ...own, text: 'бамбетель' });
    const learned = app.ownWords.list.map((each) => ({
      ...each,
      ownWordId: `${each.ownWordId}-learned`,
      daysUntilReview: undefined,
    }));

    const list = learningWithOwnWords(app.knowledge.state.learning, [
      ...app.ownWords.list,
      ...learned,
    ]);

    expect(
      list.map((item) => (item.kind === 'entry' ? item.entry.entryId : item.word.text)),
    ).toEqual(['накастлик', 'бамбетель', 'w_n1']);
  });
});
