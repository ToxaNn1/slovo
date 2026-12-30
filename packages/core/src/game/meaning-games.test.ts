import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import { renderStress } from '../entries/stress';
import { openComposition, type Composition, type CurrentGame } from '../index';
import { createMemoryContentPort } from '../testing';
import { seededRandom, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

// The three Game Modes of the meaning group (owner, 25.12): «Значення слова»,
// «Синоніми» and «Встав слово», each a Game of its own.

const LEMMAS = [
  'кабиця',
  'ослін',
  'бекеш',
  'жупан',
  'оброк',
  'вирій',
  'лутка',
  'сволок',
  'полиця',
  'скриня',
  'макітра',
  'рогач',
  'черінь',
  'припічок',
  'кочерга',
  'миска',
  'глечик',
  'кужіль',
];
const SYNONYMS = [
  'вогнище',
  'лава',
  'кожух',
  'каптан',
  'данина',
  'теплокраї',
  'підвіконня',
  'балка',
  'поличка',
  'куфер',
  'горщик',
  'ухват',
  'подина',
  'запічок',
  'коцюба',
  'тарілка',
  'дзбан',
  'пряжа',
];
const MEANINGS = [
  'Відкрите вогнище надворі.',
  'Довга лава без спинки.',
  'Теплий верхній одяг.',
  'Старовинний чоловічий одяг.',
  'Плата панові продуктами.',
  'Теплі краї для птахів.',
  'Нижня частина віконної рами.',
  'Головна балка стелі.',
  'Дошка для посуду на стіні.',
  'Великий дерев’яний ящик.',
  'Глиняна посудина для маку.',
  'Знаряддя для горщиків у печі.',
  'Під печі, де горить вогонь.',
  'Виступ біля челюстей печі.',
  'Залізний прут для жару.',
  'Глибока посудина для страви.',
  'Глиняна посудина для молока.',
  'Волокно на прядці.',
];

const words: Word[] = LEMMAS.map((lemma, index) =>
  word(`w_${String(index).padStart(2, '0')}`, {
    lemma,
    stress: [1],
    primaryDefinition: MEANINGS[index] ?? '',
    synonyms: [SYNONYMS[index] ?? ''],
    examples: [{ text: `Там була ${lemma} у хаті.` }],
  }),
);

const content = createMemoryContentPort({ words });

async function run(seed = 11): Promise<Composition> {
  const app = await openComposition({
    content,
    edition: testEdition(),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: { now: () => new Date('2026-12-25T09:00:00+02:00'), timeZone: () => 'Europe/Kyiv' },
    random: seededRandom(seed),
  });
  const planning = () => app.game.state.modes.some((offer) => 'planning' in offer);
  if (planning()) {
    await new Promise<void>((resolve) => {
      const stop = app.game.subscribe(() => {
        if (planning()) return;
        stop();
        resolve();
      });
    });
  }
  return app;
}

function current(app: Composition): CurrentGame {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  return game;
}

const byLemma = (prompt: string) => words.find((each) => renderStress(each) === prompt);
/** The text of the right option of a Round of the mode, read off the content. */
const RIGHT: Record<string, (prompt: string, definition: string | undefined) => string> = {
  'word-definition': (prompt) =>
    words.find(({ lemma }) => lemma === prompt)?.primaryDefinition ?? '',
  synonyms: (prompt) => byLemma(prompt)?.synonyms[0] ?? '',
  'fill-gap': (_, definition) => {
    const asked = words.find(({ primaryDefinition }) => primaryDefinition === definition);
    return asked === undefined ? '' : renderStress(asked);
  },
};

/** Plays a Game in the mode to its end, the right option picked while `right` says so. */
async function play(app: Composition, modeId: string, right: (place: number) => boolean) {
  await app.game.start(modeId);
  let place = 0;
  while (current(app).status === 'playing') {
    const { round } = current(app);
    if (round.form !== 'pick') throw new Error(`A ${round.form} Round`);
    const text = RIGHT[modeId]?.(round.prompt, round.definition) ?? '';
    const correct = round.options.findIndex((option) => option.text === text);
    expect(correct).toBeGreaterThanOrEqual(0);
    await app.game.answer({
      form: 'pick',
      option: right(place) ? correct : (correct + 1) % round.options.length,
    });
    place += 1;
    if (current(app).status === 'answered') await app.game.next();
  }
  return { game: current(app), played: place };
}

describe.each(['word-definition', 'synonyms', 'fill-gap'])('a Game of «%s»', (modeId) => {
  it('has 15 Rounds and 3 Lives', async () => {
    const app = await run();
    await app.game.start(modeId);

    expect(current(app)).toMatchObject({ modeId, roundLimit: 15, lives: 3, livesAtStart: 3 });
  });

  it('plays all 15 Rounds right, and keeps the Best result of its own mode alone', async () => {
    const app = await run();
    const { played } = await play(app, modeId, () => true);

    expect(played).toBe(15);
    const bests = app.game.state.modes
      .filter(({ best }) => best !== undefined)
      .map(({ modeId: id, best }) => [id, best]);
    expect(bests).toEqual([[modeId, { result: 15, of: 15 }]]);
  });

  it('ends with the third wrong answer', async () => {
    const app = await run();
    const { game, played } = await play(app, modeId, () => false);

    expect(played).toBe(3);
    expect(game.end).toMatchObject({ kind: 'lives-over' });
  });
});
