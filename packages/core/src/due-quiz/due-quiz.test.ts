import { describe, expect, it } from 'vitest';

import { STRESS_MARK, type FeatureSwitch, type Word } from '@slovo/contracts';

import { withoutStress } from '../entries/stress';
import { openComposition, type Composition, type DueQuestion } from '../index';
import { createMemoryContentPort } from '../testing';
import type { AnalyticsPort } from '../analytics/analytics';
import {
  analyticsInto,
  askedBy,
  fakeClock,
  randomOf,
  settle,
  testEdition,
  word,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const nouns: readonly Word[] = Array.from({ length: 6 }, (_, index) => word(`w_n${String(index)}`));
const verbs: readonly Word[] = Array.from({ length: 6 }, (_, index) =>
  word(`w_v${String(index)}`, { partOfSpeech: 'verb' }),
);
const words = [...nouns, ...verbs];

/** 09:00 in Kyiv on the local day `date` (`YYYY-MM-DD`). */
const morningOf = (date: string) => `${date}T09:00:00+03:00`;

/** The Core composition of one app run on the day, over the records, so the user state survives between runs. */
async function run({
  records,
  on,
  content = words,
  switches = ['knowledge', 'dueQuiz'],
  analytics,
}: {
  records: Map<string, string>;
  on: string;
  content?: readonly Word[];
  switches?: readonly FeatureSwitch[];
  analytics?: AnalyticsPort;
}): Promise<Composition> {
  const { clock } = fakeClock(morningOf(on));
  return openComposition({
    content: createMemoryContentPort({ words: content }),
    edition: testEdition({ isFeatureEnabled: (feature) => switches.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: randomOf(0.25),
    ...(analytics === undefined ? {} : { analytics: analyticsInto(analytics) }),
  });
}

/** Marks the Words Unknown on 1 May, so their Review is due on 2 May. */
async function learning(records: Map<string, string>, ids: readonly string[], content = words) {
  const app = await run({ records, on: '2026-05-01', content });
  for (const id of ids) await app.knowledge.set(id, 'unknown');
}

/** The reader picks `option` of the question and the list keeps the pick. */
const answer = (app: Composition, question: DueQuestion, option: number) => {
  app.dueQuiz.pick(question, option);
  return app.dueQuiz.keepPicks();
};

/** The questions of the Words alone: no Own Word is kept in these tests. */
const ofWords = (questions: readonly DueQuestion[]) =>
  questions.filter((question) => question.kind === 'word');

describe('the Due Quiz', () => {
  it('asks the Words due for Review today, in the «Вчу» order, and no Word due later', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2']);
    const app = await run({ records, on: '2026-05-02' });
    await app.knowledge.set('w_n3', 'unknown');

    const questions = await askedBy(app);

    expect(ofWords(questions).map(({ wordId, lemma }) => [wordId, withoutStress(lemma)])).toEqual([
      ['w_n1', 'n1'],
      ['w_v2', 'v2'],
    ]);
  });

  it('writes the Lemma with its Stress and names its stressed vowels, as a Word card does', async () => {
    const records = new Map<string, string>();
    const content = [...words, word('w_s', { lemma: 'коса', stress: [3] })];
    await learning(records, ['w_s'], content);
    const app = await run({ records, on: '2026-05-02', content });

    const [question] = ofWords(await askedBy(app));

    expect(question?.lemma).toBe(`коса${STRESS_MARK}`);
    expect(question?.stressedVowels).toEqual(['а']);
  });

  it('counts the Words due today at once, as many as it asks while each may be asked', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2']);
    const app = await run({ records, on: '2026-05-02' });
    await app.knowledge.set('w_n3', 'unknown');

    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 2 });
    expect(await askedBy(app)).toHaveLength(2);
  });

  it('counts none due with the dueQuiz Feature Switch off', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const app = await run({ records, on: '2026-05-02', switches: ['knowledge'] });

    expect(app.dueQuiz.state).toEqual({ kind: 'none' });
  });

  it('asks nothing while nothing is due', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);

    const app = await run({ records, on: '2026-05-01' });

    expect(await askedBy(app)).toEqual([]);
  });

  it('asks nothing with the dueQuiz Feature Switch off', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);

    const app = await run({ records, on: '2026-05-02', switches: ['knowledge'] });

    expect(await askedBy(app)).toEqual([]);
  });

  it('gives three distinct meanings, the Word’s own at `right`, of its part of speech first', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const app = await run({ records, on: '2026-05-02' });

    const [question] = await askedBy(app);

    expect(question?.meanings).toHaveLength(3);
    expect(new Set(question?.meanings).size).toBe(3);
    expect(question?.meanings[question.right]).toBe('The meaning of n1.');
    const nounMeanings = new Set(nouns.map((noun) => noun.primaryDefinition));
    expect(question?.meanings.every((meaning) => nounMeanings.has(meaning))).toBe(true);
  });

  it('never gives the same meaning twice, nor a homonym’s', async () => {
    const content = [
      word('w_a1', { lemma: 'коса' }),
      word('w_a2', { lemma: 'коса', primaryDefinition: 'A spit of land.' }),
      word('w_b', { primaryDefinition: 'The meaning of коса.' }),
      word('w_c'),
      word('w_d'),
    ];
    const records = new Map<string, string>();
    await learning(records, ['w_a1'], content);
    const app = await run({ records, on: '2026-05-02', content });

    const [question] = await askedBy(app);

    expect(question?.meanings).toHaveLength(3);
    expect(question?.meanings).not.toContain('A spit of land.');
    expect(question?.meanings.filter((meaning) => meaning === 'The meaning of коса.')).toHaveLength(
      1,
    );
  });

  it('leaves out a Word without two more meanings', async () => {
    const content = [word('w_a'), word('w_b')];
    const records = new Map<string, string>();
    await learning(records, ['w_a', 'w_b'], content);

    const app = await run({ records, on: '2026-05-02', content });

    expect(await askedBy(app)).toEqual([]);
  });

  it('keeps the same Distractors in the same order all the day, after a relaunch too', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2']);

    const first = await askedBy(await run({ records, on: '2026-05-02' }));
    const again = await askedBy(await run({ records, on: '2026-05-02' }));

    expect(again).toEqual(first);
  });

  it('marks the Word Known on the right meaning, so it is no longer due today', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2']);
    const app = await run({ records, on: '2026-05-02' });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('no question');

    await answer(app, question, question.right);

    expect(app.knowledge.state.shown.get('w_n1')).toBe('known');
    expect(app.knowledge.state.due).not.toContain('w_n1');
    expect(ofWords(await askedBy(app)).map(({ wordId }) => wordId)).toEqual(['w_v2']);
  });

  it('marks the Word Unknown on another meaning, its Review again in 1 day', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const app = await run({ records, on: '2026-05-02' });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('no question');

    await answer(app, question, (question.right + 1) % 3);

    expect(app.knowledge.state.shown.get('w_n1')).toBe('unknown');
    expect(app.knowledge.state.learning).toMatchObject([{ entryId: 'w_n1', daysUntilReview: 1 }]);
    expect(await askedBy(app)).toEqual([]);
  });

  it('takes one answer per Word and no option outside its meanings', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const app = await run({ records, on: '2026-05-02' });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('no question');

    await answer(app, question, 3);
    expect(app.knowledge.state.due).toContain('w_n1');
    await answer(app, question, (question.right + 1) % 3);

    await answer(app, question, question.right);
    expect(app.knowledge.state.shown.get('w_n1')).toBe('unknown');
  });

  it('gives the questions asked last at once, without a Word answered since', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2']);
    const app = await run({ records, on: '2026-05-02' });
    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 2 });
    const questions = await askedBy(app);
    expect(app.dueQuiz.state).toEqual({ kind: 'asked', questions });
    expect(app.dueQuiz.state).toBe(app.dueQuiz.state);

    await app.knowledge.set('w_n1', 'known');

    expect(app.dueQuiz.state).toEqual({ kind: 'asked', questions: [questions[1]] });
  });

  it('takes no Hidden Word as a Distractor', async () => {
    const content = [word('w_a'), word('w_b'), word('w_c')];
    const records = new Map<string, string>();
    await learning(records, ['w_a'], content);
    const app = await run({ records, on: '2026-05-02', content });

    await app.hiddenEntries.hide('w_c');

    expect(await askedBy(app)).toEqual([]);
  });

  it('takes no Word hidden after it was asked once as a Distractor', async () => {
    const content = [word('w_a'), word('w_b'), word('w_c')];
    const records = new Map<string, string>();
    await learning(records, ['w_a'], content);
    const app = await run({ records, on: '2026-05-02', content });
    expect(await askedBy(app)).toHaveLength(1);

    await app.hiddenEntries.hide('w_c');

    expect(await askedBy(app)).toEqual([]);
  });

  it('asks its Words in turns of the device schedule, the same questions as in one piece', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1', 'w_v2', 'w_n3']);
    const inOnePiece = await askedBy(await run({ records, on: '2026-05-02' }));
    const { clock: still, advance } = fakeClock(morningOf('2026-05-02'));
    // Each Word takes a while to ask: the clock moves 5 ms on every read.
    const clock = {
      ...still,
      now: () => {
        advance(5);
        return still.now();
      },
    };
    const turns: (() => void)[] = [];
    const app = await openComposition({
      content: createMemoryContentPort({ words }),
      edition: testEdition({
        isFeatureEnabled: (feature) => feature === 'knowledge' || feature === 'dueQuiz',
      }),
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock,
      random: randomOf(0.25),
      schedule: (turn, delay) => {
        if (delay === 0) turns.push(turn);
        return () => undefined;
      },
    });

    app.dueQuiz.subscribe(() => undefined);
    await settle();
    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 3 });
    expect(turns.length).toBeGreaterThan(0);
    while (turns.length > 0) {
      for (const turn of turns.splice(0)) turn();
      await settle();
    }

    expect(app.dueQuiz.state).toEqual({ kind: 'asked', questions: inOnePiece });

    const first = app.dueQuiz.state;
    // Asked twice at once, the later ask done first: the earlier one never takes its place.
    const paused = async (id: string) => {
      await app.knowledge.set(id, 'unknown');
      while (turns.length === 0) await settle();
      return turns.splice(0);
    };
    const finish = async (turn: readonly (() => void)[]) => {
      for (const go of turn) go();
      await settle();
      while (turns.length > 0) {
        for (const go of turns.splice(0)) go();
        await settle();
      }
    };
    const earlier = await paused('w_n4');
    const later = await paused('w_n5');
    await finish(later);
    const last = app.dueQuiz.state;
    await finish(earlier);

    expect(last).not.toBe(first);
    expect(app.dueQuiz.state).toBe(last);
  });

  it('asks no Word kept out of the games and offers none as a Distractor (ADR 0232)', async () => {
    const plain = [word('w_a'), word('w_b'), word('w_c')];
    const asked = [word('w_a', { outOfGame: true }), word('w_b'), word('w_c')];
    const offered = [word('w_a'), word('w_b'), word('w_c', { outOfGame: true })];
    const questionsOver = async (content: typeof plain) => {
      const records = new Map<string, string>();
      await learning(records, ['w_a'], content);
      return askedBy(await run({ records, on: '2026-05-02', content }));
    };

    expect(await questionsOver(plain)).toHaveLength(1);
    expect(await questionsOver(asked)).toEqual([]);
    expect(await questionsOver(offered)).toEqual([]);
  });

  it('leaves out a due Word that is no longer eligible, outside the Rarity Range', async () => {
    const content = [
      word('w_a', { rarity: 3 }),
      word('w_b', { rarity: 4 }),
      word('w_c', { rarity: 4 }),
      word('w_d', { rarity: 4 }),
    ];
    const records = new Map<string, string>();
    await learning(records, ['w_a', 'w_b'], content);
    const switches: readonly FeatureSwitch[] = ['knowledge', 'dueQuiz', 'rarityCeiling'];
    const app = await run({ records, on: '2026-05-02', content, switches });

    await app.rarityRange.set({ from: 4, to: 5 });

    expect(ofWords(await askedBy(app)).map(({ wordId }) => wordId)).toEqual(['w_b']);
  });

  it('orders a Word’s meanings afresh on another local day', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const days = ['2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06'];
    const asked = new Set<string>();
    for (const on of days) {
      const [question] = await askedBy(await run({ records, on }));
      asked.add(JSON.stringify(question));
    }

    expect(asked.size).toBeGreaterThan(1);
  });

  it('takes the first meaning as an answer, and no option that is negative or not whole', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const app = await run({ records, on: '2026-05-02' });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('no question');

    await answer(app, question, -1);
    await answer(app, question, 0.5);
    expect(app.knowledge.state.due).toContain('w_n1');

    await answer(app, question, 0);
    expect(app.knowledge.state.shown.get('w_n1')).toBe(question.right === 0 ? 'known' : 'unknown');
  });

  // ADR 0211: where several Definitions share a screen, a Word shows its Short Definition.
  it('shows the Short Definition of a Word that has one, right or Distractor, and the primary Definition of the others', async () => {
    const content = [
      word('w_a', { shortDefinition: 'A, in short.' }),
      word('w_b'),
      word('w_c', { shortDefinition: 'C, in short.' }),
    ];
    const records = new Map<string, string>();
    await learning(records, ['w_a', 'w_b'], content);
    const app = await run({ records, on: '2026-05-02', content });

    const questions = await askedBy(app);

    const shown = ['A, in short.', 'The meaning of b.', 'C, in short.'];
    expect(
      ofWords(questions).map(({ wordId, meanings, right }) => [wordId, meanings[right]]),
    ).toEqual([
      ['w_a', 'A, in short.'],
      ['w_b', 'The meaning of b.'],
    ]);
    for (const { meanings } of questions) expect([...meanings].sort()).toEqual([...shown].sort());
  });

  it('never gives two meanings alike by the text shown, nor the Short Definition of a Word that means the same', async () => {
    const asked = word('w_a', { shortDefinition: 'Short a.' });
    const content = [
      asked,
      // Shows the asked Word's shown text, as its Short or its primary Definition.
      word('w_b', { shortDefinition: 'SHORT  a.' }),
      word('w_c', { primaryDefinition: 'short a.' }),
      // Means what the asked Word means, whatever it shows.
      word('w_d', { primaryDefinition: asked.primaryDefinition, shortDefinition: 'A twin.' }),
      word('w_e', { shortDefinition: asked.primaryDefinition.toUpperCase() }),
      // Two Words that show one text.
      word('w_f', { shortDefinition: 'Short f.' }),
      word('w_g', { shortDefinition: 'short  F.' }),
      word('w_h'),
    ];
    const records = new Map<string, string>();
    await learning(records, ['w_a'], content);
    const app = await run({ records, on: '2026-05-02', content });

    const [question] = await askedBy(app);

    expect(question?.meanings[question.right]).toBe('Short a.');
    expect(
      question?.meanings.map((meaning) => meaning.toLowerCase().replaceAll(/\s+/g, ' ')).sort(),
    ).toEqual(['short a.', 'short f.', 'the meaning of h.']);
  });
});

// Ticket #2617: the meaning picked in the Due Quiz reaches Analytics, by its Word's id.
describe('the Due Quiz and Analytics', () => {
  /** A port that keeps the pickAnswered events that reached it. */
  function picksPort() {
    const events: unknown[] = [];
    const port: AnalyticsPort = {
      track: (event, properties) => {
        if (event === 'pickAnswered') events.push(properties);
      },
      stop: () => undefined,
    };
    return { port, events };
  }

  const on: readonly FeatureSwitch[] = [
    'knowledge',
    'dueQuiz',
    'analytics',
    'analyticsPickAnswers',
  ];

  it('sends the meaning picked with due-quiz, the Word asked and the Words whose meanings it showed', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const { port, events } = picksPort();
    const app = await run({ records, on: '2026-05-02', switches: on, analytics: port });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('No question');
    const byMeaning = new Map(words.map((each) => [each.primaryDefinition, each.id]));
    const keys = question.meanings.map((meaning) => byMeaning.get(meaning));
    const wrong = (question.right + 1) % question.meanings.length;

    await answer(app, question, wrong);
    await settle();

    expect(events).toEqual([
      { mode: 'due-quiz', entryId: 'w_n1', options: keys, chosen: keys[wrong], right: false },
    ]);
    expect(keys[question.right]).toBe('w_n1');
  });

  it('sends none with analyticsPickAnswers off', async () => {
    const records = new Map<string, string>();
    await learning(records, ['w_n1']);
    const { port, events } = picksPort();
    const app = await run({
      records,
      on: '2026-05-02',
      switches: ['knowledge', 'dueQuiz', 'analytics'],
      analytics: port,
    });
    const [question] = await askedBy(app);
    if (question === undefined) throw new Error('No question');

    await answer(app, question, question.right);
    await settle();

    expect(events).toEqual([]);
  });
});
