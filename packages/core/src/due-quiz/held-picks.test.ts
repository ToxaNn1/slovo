import { describe, expect, it, vi } from 'vitest';

import type { FeatureSwitch } from '@slovo/contracts';

import type { AnalyticsPort } from '../analytics/analytics';
import {
  openComposition,
  type Composition,
  type DueQuestion,
  type DueQuizPicksPort,
} from '../index';
import { createMemoryContentPort, createMemoryDueQuizPicks } from '../testing';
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

const words = ['w_a', 'w_b', 'w_c', 'w_d'].map((id) => word(id));
const ON: readonly FeatureSwitch[] = [
  'knowledge',
  'dueQuiz',
  'ownWords',
  'analytics',
  'analyticsPickAnswers',
];

/** One app run on the day over what the device keeps: the records and the picks not yet marked. */
async function run({
  records,
  picks = createMemoryDueQuizPicks(),
  on = '2026-05-02',
  sent = [],
  reportDueQuizError,
  content = createMemoryContentPort({ words }),
}: {
  records: Map<string, string>;
  picks?: DueQuizPicksPort;
  on?: string;
  /** The Entry id of each `pickAnswered` sent. */
  sent?: unknown[];
  reportDueQuizError?: (error: unknown) => void;
  content?: ReturnType<typeof createMemoryContentPort>;
}): Promise<Composition> {
  const analytics: AnalyticsPort = {
    track: (event, properties) => {
      if (event === 'pickAnswered') sent.push(new Map(Object.entries(properties)).get('entryId'));
    },
    stop: () => undefined,
  };
  return openComposition({
    content,
    edition: testEdition({ isFeatureEnabled: (feature) => ON.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock(`${on}T09:00:00+03:00`).clock,
    random: randomOf(0.25),
    dueQuizPicks: picks,
    analytics: analyticsInto(analytics),
    ...(reportDueQuizError === undefined ? {} : { reportDueQuizError }),
  });
}

/** The records of a reader whose Words, and an Own Word when asked, are due on 2 May. */
async function due(ids: readonly string[], ownWord = false): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  const app = await run({ records, on: '2026-05-01' });
  for (const id of ids) await app.knowledge.set(id, 'unknown');
  if (ownWord) {
    await app.ownWords.add({ text: 'накастлик', meaning: 'Тумбочка.', partOfSpeech: 'noun' });
  }
  return records;
}

/** The questions asked, each there. */
async function questionsOf(app: Composition): Promise<readonly [DueQuestion, DueQuestion]> {
  const [first, second] = await askedBy(app);
  if (first === undefined || second === undefined) throw new Error('Two were due.');
  return [first, second];
}

const wrongOf = ({ right }: DueQuestion) => (right + 1) % 3;
const locked = () => new Error('database is locked');
const markOf = (app: Composition, id: string) => app.knowledge.state.shown.get(id);
/** The ids the Due Quiz shows now. */
const shownIds = ({ dueQuiz: { state } }: Composition) =>
  state.kind === 'asked'
    ? state.questions.map((each) => (each.kind === 'word' ? each.wordId : each.text))
    : [];

/** Holds the next change of the Knowledge Marks until the test keeps or fails it. */
function holdMarks(app: Composition) {
  let keep!: () => void;
  let fail!: (error: Error) => void;
  const setAll = app.knowledge.setAll.bind(app.knowledge);
  vi.spyOn(app.knowledge, 'setAll').mockImplementationOnce(async (marks) => {
    await new Promise<void>((resolve, reject) => {
      keep = resolve;
      fail = reject;
    });
    return setAll(marks);
  });
  return {
    keep: () => {
      keep();
    },
    fail: (error: Error) => {
      fail(error);
    },
  };
}

describe('the picks the Due Quiz holds', () => {
  it('marks nothing at a pick, then every Word picked as one change', async () => {
    const app = await run({ records: await due(['w_a', 'w_b']) });
    const [first, second] = await questionsOf(app);
    let told = 0;
    app.knowledge.subscribe(() => (told += 1));

    app.dueQuiz.pick(first, first.right);
    app.dueQuiz.pick(second, wrongOf(second));
    expect(shownIds(app)).toEqual(['w_a', 'w_b']);
    expect(told).toBe(0);
    await app.dueQuiz.keepPicks();

    expect(told).toBe(1);
    expect([markOf(app, 'w_a'), markOf(app, 'w_b')]).toEqual(['known', 'unknown']);
    expect(app.dueQuiz.state).toEqual({ kind: 'none' });
  });

  it('marks a Word picked twice by the later pick, once', async () => {
    const sent: unknown[] = [];
    const app = await run({ records: await due(['w_a', 'w_b']), sent });
    const [first] = await questionsOf(app);

    app.dueQuiz.pick(first, wrongOf(first));
    app.dueQuiz.pick(first, first.right);
    await app.dueQuiz.keepPicks();
    await app.dueQuiz.keepPicks();
    await settle();

    expect(markOf(app, 'w_a')).toBe('known');
    expect(sent).toEqual(['w_a']);
  });

  it('marks a pick the app was killed before marking in the next run, and tells Analytics', async () => {
    const records = await due(['w_a', 'w_b']);
    const picks = createMemoryDueQuizPicks();
    const killed = await run({ records, picks });
    const [first] = await questionsOf(killed);
    killed.dueQuiz.pick(first, first.right);

    const sent: unknown[] = [];
    const next = await run({ records, picks: createMemoryDueQuizPicks(picks.get()), sent });
    await next.dueQuiz.keepPicks();
    await settle();

    expect(markOf(next, 'w_a')).toBe('known');
    expect(sent).toEqual(['w_a']);
  });

  it('marks the picks an earlier version of the app held', async () => {
    const quiz = { meanings: ['One.', 'Two.', 'Three.'], right: 0 };
    const held = JSON.stringify([
      // Before Own Words a pick named no kind.
      { question: { wordId: 'w_a', lemma: 'a', stressedVowels: [], ...quiz }, option: 0 },
      {
        question: { kind: 'word', wordId: 'w_b', lemma: 'b', stressedVowels: [], ...quiz },
        option: 2,
      },
    ]);
    const app = await run({
      records: await due(['w_a', 'w_b']),
      picks: createMemoryDueQuizPicks(held),
    });

    await app.dueQuiz.keepPicks();

    expect([markOf(app, 'w_a'), markOf(app, 'w_b')]).toEqual(['known', 'unknown']);
  });

  it.each(['not JSON', '[1]', '{}'])('goes on past picks it can’t read: %s', async (held) => {
    const app = await run({
      records: await due(['w_a', 'w_b']),
      picks: createMemoryDueQuizPicks(held),
    });
    const [first] = await questionsOf(app);

    app.dueQuiz.pick(first, first.right);
    await app.dueQuiz.keepPicks();

    expect(shownIds(app)).toEqual(['w_b']);
  });

  it('lets a Word go as its mark is being kept, and brings it back with its pick when that fails', async () => {
    const app = await run({ records: await due(['w_a', 'w_b']) });
    const [first] = await questionsOf(app);
    const shown: (readonly string[])[] = [];
    app.dueQuiz.subscribe(() => shown.push(shownIds(app)));
    await settle();
    shown.length = 0;
    const marks = holdMarks(app);

    app.dueQuiz.pick(first, first.right);
    const kept = app.dueQuiz.keepPicks();
    expect(shown).toEqual([['w_b']]);
    // Asked again meanwhile, it is still out.
    expect((await askedBy(app)).map((each) => each.kind === 'word' && each.wordId)).toEqual([
      'w_b',
    ]);
    marks.fail(locked());
    await expect(kept).rejects.toThrow('database is locked');
    expect(shown.at(-1)).toEqual(['w_a', 'w_b']);

    await app.dueQuiz.keepPicks();
    expect(markOf(app, 'w_a')).toBe('known');
  });

  it('counts no Word whose mark is being kept before the first questions are asked', async () => {
    const records = await due(['w_a', 'w_b']);
    const picks = createMemoryDueQuizPicks();
    const killed = await run({ records, picks });
    const [first] = await questionsOf(killed);
    killed.dueQuiz.pick(first, first.right);
    const app = await run({ records, picks: createMemoryDueQuizPicks(picks.get()) });
    const marks = holdMarks(app);
    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 2 });

    const kept = app.dueQuiz.keepPicks();

    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 1 });
    await settle();
    marks.keep();
    await kept;
  });

  it('marks a Word answered again after its mark failed by the new answer', async () => {
    const app = await run({ records: await due(['w_a', 'w_b']) });
    const [first] = await questionsOf(app);
    vi.spyOn(app.knowledge, 'setAll').mockRejectedValueOnce(locked());

    app.dueQuiz.pick(first, wrongOf(first));
    await expect(app.dueQuiz.keepPicks()).rejects.toThrow('database is locked');
    app.dueQuiz.pick(first, first.right);
    await app.dueQuiz.keepPicks();

    expect(markOf(app, 'w_a')).toBe('known');
  });

  it('holds a pick made during a mark for the next one, through a kill too', async () => {
    const records = await due(['w_a', 'w_b']);
    const picks = createMemoryDueQuizPicks();
    const app = await run({ records, picks });
    const [first, second] = await questionsOf(app);
    const marks = holdMarks(app);

    app.dueQuiz.pick(first, first.right);
    const kept = app.dueQuiz.keepPicks();
    await settle();
    app.dueQuiz.pick(second, second.right);
    marks.keep();
    await kept;
    expect(shownIds(app)).toEqual(['w_b']);

    const next = await run({ records, picks: createMemoryDueQuizPicks(picks.get()) });
    await next.dueQuiz.keepPicks();
    expect([markOf(next, 'w_a'), markOf(next, 'w_b')]).toEqual(['known', 'known']);
  });

  it('marks a Word by the pick made while its earlier mark was failing', async () => {
    const app = await run({ records: await due(['w_a', 'w_b']) });
    const [first] = await questionsOf(app);
    const marks = holdMarks(app);

    app.dueQuiz.pick(first, wrongOf(first));
    const kept = app.dueQuiz.keepPicks();
    await settle();
    app.dueQuiz.pick(first, first.right);
    marks.fail(locked());
    await expect(kept).rejects.toThrow('database is locked');
    await app.dueQuiz.keepPicks();

    expect(markOf(app, 'w_a')).toBe('known');
  });

  it('marks a pick once when the composition reopens before or during its mark', async () => {
    const records = await due(['w_a', 'w_b']);
    const picks = createMemoryDueQuizPicks();
    const sent: unknown[] = [];
    const before = await run({ records, picks, sent });
    const [first, second] = await questionsOf(before);
    const marks = holdMarks(before);
    before.dueQuiz.pick(first, first.right);
    const kept = before.dueQuiz.keepPicks();
    await settle();
    before.dueQuiz.pick(second, second.right);

    // It read the user state before the mark was kept, so the Word is due in it still.
    const after = await run({ records, picks, sent });
    expect((await askedBy(after)).map((each) => each.kind === 'word' && each.wordId)).toEqual([
      'w_b',
    ]);
    const setAll = vi.spyOn(after.knowledge, 'setAll');
    const keptAfter = after.dueQuiz.keepPicks();
    marks.keep();
    await Promise.all([kept, keptAfter]);
    await settle();

    expect(setAll.mock.calls).toEqual([[[{ entryId: 'w_b', mark: 'known' }]]]);
    expect(sent).toEqual(['w_a', 'w_b']);
  });

  it('keeps an Own Word’s pick when its mark fails, and never marks the Words picked with it again', async () => {
    const records = await due(['w_a'], true);
    const picks = createMemoryDueQuizPicks();
    const sent: unknown[] = [];
    const app = await run({ records, picks, sent });
    for (const question of await questionsOf(app)) {
      app.dueQuiz.pick(question, question.kind === 'word' ? wrongOf(question) : question.right);
    }
    vi.spyOn(app.ownWords, 'mark').mockRejectedValueOnce(locked());

    await expect(app.dueQuiz.keepPicks()).rejects.toThrow('database is locked');
    await settle();
    expect(shownIds(app)).toEqual(['накастлик']);
    expect(sent).toEqual(['w_a']);

    // The Word, marked Unknown, is due again on the next day: yesterday's pick is not for it.
    const next = await run({
      records,
      picks: createMemoryDueQuizPicks(picks.get()),
      on: '2026-05-03',
      sent,
    });
    expect(next.knowledge.state.due).toEqual(['w_a']);
    await next.dueQuiz.keepPicks();
    await settle();

    expect(next.knowledge.state.due).toEqual(['w_a']);
    expect(next.ownWords.list.map(({ shown }) => shown)).toEqual(['known']);
    expect(sent).toEqual(['w_a']);
  });

  it('lets only the Words marked go when the marks fail partway', async () => {
    const sent: unknown[] = [];
    const app = await run({ records: await due(['w_a', 'w_b']), sent });
    const [first, second] = await questionsOf(app);
    app.dueQuiz.pick(first, wrongOf(first));
    app.dueQuiz.pick(second, second.right);
    vi.spyOn(app.knowledge, 'setAll').mockImplementationOnce(async () => {
      await app.knowledge.set('w_a', 'unknown');
      throw locked();
    });

    await expect(app.dueQuiz.keepPicks()).rejects.toThrow('database is locked');
    await settle();
    expect(sent).toEqual(['w_a']);
    expect(shownIds(app)).toEqual(['w_b']);

    await app.dueQuiz.keepPicks();
    await settle();
    expect(markOf(app, 'w_b')).toBe('known');
    expect(sent).toEqual(['w_a', 'w_b']);
  });

  it('marks an Own Word though the Words picked with it fail', async () => {
    const app = await run({ records: await due(['w_a'], true) });
    for (const question of await questionsOf(app)) app.dueQuiz.pick(question, question.right);
    vi.spyOn(app.knowledge, 'setAll').mockRejectedValueOnce(locked());

    await expect(app.dueQuiz.keepPicks()).rejects.toThrow('database is locked');

    expect(app.ownWords.list.map(({ shown }) => shown)).toEqual(['known']);
    expect(shownIds(app)).toEqual(['w_a']);
  });
});

describe('the Due Quiz as a list listens to it', () => {
  it('asks again with each change while listened to, and not after', async () => {
    const app = await run({ records: await due(['w_a', 'w_b']) });
    const [first] = await questionsOf(app);
    const leave = app.dueQuiz.subscribe(() => undefined);
    await app.hiddenEntries.hide('w_a');
    await settle();
    expect(shownIds(app)).toEqual(['w_b']);
    await app.hiddenEntries.restore('w_a');
    await settle();
    expect(shownIds(app)).toEqual(['w_a', 'w_b']);

    leave();
    leave();
    let told = 0;
    const stop = app.dueQuiz.subscribe(() => (told += 1));
    stop();
    await settle();
    app.dueQuiz.pick(first, first.right);
    await app.dueQuiz.keepPicks();

    expect(told).toBe(0);
  });

  it('shows nothing when the questions can’t be asked, says why, and asks again with the next change', async () => {
    const records = await due(['w_a', 'w_b']);
    const content = createMemoryContentPort({ words });
    let failing = false;
    const errors: unknown[] = [];
    const app = await run({
      records,
      reportDueQuizError: (error) => errors.push(error),
      content: {
        ...content,
        listWords: () => (failing ? Promise.reject(locked()) : content.listWords()),
        getEntries: (ids) => (failing ? Promise.reject(locked()) : content.getEntries(ids)),
      },
    });
    failing = true;
    app.dueQuiz.subscribe(() => undefined);
    expect(app.dueQuiz.state).toEqual({ kind: 'asking', due: 2 });
    await settle();
    expect(app.dueQuiz.state).toEqual({ kind: 'none' });
    expect(errors).toEqual([locked()]);

    failing = false;
    await app.knowledge.set('w_a', 'known');
    await settle();

    expect(shownIds(app)).toEqual(['w_b']);
  });
});
