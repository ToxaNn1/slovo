import { describe, expect, it, vi } from 'vitest';

import type {
  Category,
  Correction,
  EntryKind,
  FeatureSwitch,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';

import { openRemoteSwitches } from '../index';
import { createEntries, EVERYTHING_IN } from './entries';
import { createFakeBackend, createMemoryContentPort } from '../testing';
import {
  countingReads,
  fakeClock,
  idiom,
  openLiveEntries,
  randomOf,
  readerFacts,
  switchStatesOf,
  testEdition,
  testComparison,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

function word(id: string, overrides: Partial<Word> = {}): Word {
  return {
    kind: 'word',
    id,
    lemma: id.slice(2),
    stress: [0],
    partOfSpeech: 'adjective',
    primaryDefinition: 'A meaning.',
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'speech',
    rarity: 1,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
    ...overrides,
  };
}

function correction(id: string, retired = false): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm: `not ${id.slice(2)}`,
    correctionType: 'surzhyk',
    standardEquivalents: [id.slice(2)],
    explanation: 'An explanation.',
    examplePair: { nonStandard: 'People say this.', standard: '**Better say this**.' },
    categoryId: 'everyday',
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired,
  };
}

const always = correction('c_always');
const chatty = correction('c_chatty');
const corrections = [always, chatty, correction('c_old', true)];
const talkative = word('w_talkative', {
  correctionIds: ['c_chatty', 'c_old', 'c_missing', 'c_always'],
});
const gone = word('w_gone', { correctionIds: ['c_always'], retired: true });
const words = [
  word('w_always', { correctionIds: ['c_always'] }),
  talkative,
  gone,
  word('w_plain', { categoryId: 'nature', rarity: 3 }),
];

const idioms = [
  idiom('i_lazy'),
  idiom('i_place', { idiomType: 'placeName' }),
  idiom('i_old', { retired: true }),
];

function synonymRow(id: string, retired = false): SynonymRow {
  return {
    kind: 'synonymRow',
    id,
    dominant: { text: 'іти', stress: [2] },
    meaning: 'Рухатися пішки.',
    members: ['простувати', 'чимчикувати', 'шкандибати', 'дибати', 'чалапати'].map((text) => ({
      text,
      stress: [0],
    })),
    sources: [{ title: 'Test source' }],
    retired,
  };
}

function tip(id: string, retired = false): Tip {
  return {
    kind: 'tip',
    id,
    title: 'A rule.',
    standardForm: 'Better say this.',
    explanation: 'An explanation.',
    sources: [{ title: 'Test source' }],
    gameQuestion: { prompt: 'Which one?', rightAnswer: 'This', wrongAnswers: ['A', 'B', 'C'] },
    retired,
  };
}

const synonymRows = [synonymRow('r_walk'), synonymRow('r_old', true)];
const tips = [tip('t_comma'), tip('t_old', true)];

/** The Language Pack's Categories, in its order. */
const categories: Category[] = [
  { id: 'speech', displayName: 'Speech', description: 'Speech.', tone: 'loud' },
  { id: 'nature', displayName: 'Nature', description: 'Nature.', tone: 'loud' },
];

/**
 * An Edition with the Corrections and Idioms Feature Switches on or off, and
 * those of Synonym Rows and Tips on unless `off` names them; `speech` and
 * `nature`, and every kind as a whole, in its default Mix.
 */
/** A backend that answers nothing, as when offline. */
function unreachableBackend() {
  const backend = createFakeBackend();
  backend.online = false;
  return backend.backend;
}

const editionWith = (corrections: boolean, idioms = true, off: readonly FeatureSwitch[] = []) =>
  testEdition({
    isFeatureEnabled: (feature) =>
      !off.includes(feature) &&
      ((feature === 'corrections' && corrections) ||
        (feature === 'idioms' && idioms) ||
        feature === 'placeNames' ||
        feature === 'synonymRows' ||
        feature === 'tips'),
    userSettingDefaults: { mix: { categoryIds: ['speech', 'nature'] } },
  });

const openContent = () =>
  createMemoryContentPort({ categories, words, corrections, idioms, synonymRows, tips });

const open = ({ correctionsSwitch = true, idiomsSwitch = true } = {}) =>
  createEntries({
    content: openContent(),
    edition: editionWith(correctionsSwitch, idiomsSwitch),
    comparison: testComparison,
    choices: EVERYTHING_IN,
  });

/**
 * The Entries over the live Mix, Rarity Range and Hidden Entries opened over
 * the user state's records, written as the user state keeps them.
 */
async function openOver(records: Record<string, unknown>, edition = editionWith(true)) {
  const port = createMemoryUserStatePort();
  await port.write(
    new Map(Object.entries(records).map(([key, value]) => [key, JSON.stringify(value)])),
  );
  return openLiveEntries({
    content: openContent(),
    edition,
    userState: await openUserState({ port }),
  });
}

type Live = Awaited<ReturnType<typeof openOver>>;

const ids = (entries: readonly { id: string }[]) => entries.map(({ id }) => id);

/** The Entries of an answer of `eligibleOfKind`, none for a refusal. */
const entriesOf = (eligible: { entries: readonly { id: string }[] } | { refusal: string }) =>
  'entries' in eligible ? eligible.entries : [];

describe('the Entries', () => {
  describe('eligible', () => {
    it('are the live Words, Corrections, Idioms, Synonym Rows and Tips, each kind in the Language Pack order', async () => {
      expect(await open().eligible()).toEqual({
        words: ['w_always', 'w_talkative', 'w_plain'],
        corrections: ['c_always', 'c_chatty'],
        idioms: ['i_lazy', 'i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
    });

    it('hold no Correction when the Edition turns Corrections off', async () => {
      expect(await open({ correctionsSwitch: false }).eligible()).toEqual({
        words: ['w_always', 'w_talkative', 'w_plain'],
        corrections: [],
        idioms: ['i_lazy', 'i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
    });

    it('tell at once of the same Entries, whatever the reader chose', async () => {
      const every = [...words, ...corrections, ...idioms, ...synonymRows, ...tips].map(
        ({ id }) => id,
      );
      const off = editionWith(false, true, ['placeNames', 'synonymRows']);
      for (const { entries, change } of [
        { ...(await openOver({})), change: () => Promise.resolve() },
        { ...(await openOver({}, off)), change: () => Promise.resolve() },
        ...(await Promise.all(
          [
            (open: Live) => open.hiddenEntries.hide('w_always'),
            (open: Live) => open.mix.setCategory('nature', false),
            (open: Live) => open.mix.setKind('idiom', false),
            (open: Live) => open.mix.setKind('correction', false),
            (open: Live) => open.rarityRange.set({ from: 2, to: 5 }),
          ].map(async (make) => {
            const open = await openOver({});
            return { ...open, change: () => make(open) };
          }),
        )),
      ]) {
        await change();
        expect(entries.eligibleAmong(every)).toEqual([]);
        expect(entries.eligibleOfKindNow('word')).toBeUndefined();
        await entries.getManyOfAnyKind(every);
        const eligible = Object.values(await entries.eligible()).flat();
        expect(ids(entries.eligibleAmong(every)).sort()).toEqual([...eligible].sort());
        for (const kind of ['word', 'correction', 'idiom'] as const) {
          const told = await entries.eligibleOfKind(kind, ['synonymRow']);
          const now = entries.eligibleOfKindNow(kind, ['synonymRow']);
          if (now === undefined) throw new Error('The live Entries are read');
          expect(ids(entriesOf(now)).sort()).toEqual(ids(entriesOf(told)).sort());
          expect('refusal' in now).toBe('refusal' in told);
        }
      }
    });

    it('hold no Idiom when the Edition turns Idioms off', async () => {
      const entries = open({ idiomsSwitch: false });

      expect((await entries.eligible()).idioms).toEqual([]);
      expect(entriesOf(await entries.eligibleOfKind('idiom'))).toEqual([]);
    });

    it('hold no place-name Idiom when the Edition turns place names off, the other Idioms kept', async () => {
      const entries = createEntries({
        content: openContent(),
        edition: editionWith(true, true, ['placeNames']),
        comparison: testComparison,
        choices: EVERYTHING_IN,
      });

      expect((await entries.eligible()).idioms).toEqual(['i_lazy']);
      expect(ids(entriesOf(await entries.eligibleOfKind('idiom')))).toEqual(['i_lazy']);
    });

    it('hold no place-name Idiom while Idioms are off, whatever the place-name switch says', async () => {
      const entries = open({ idiomsSwitch: false });

      expect((await entries.eligible()).idioms).toEqual([]);
    });

    it('hold no Idiom when Idioms are turned off remotely, by the answer the device kept', async () => {
      const port = createMemoryUserStatePort();
      const userState = await openUserState({ port });
      await port.write(
        new Map([
          [
            'edition.switches',
            JSON.stringify({
              rules: [{ id: 'kill', feature: 'idioms', verdict: 'off', targets: {} }],
              minimums: {},
              etag: '"kill"',
              clockOffsetMs: 0,
            }),
          ],
        ]),
      );
      const remote = await openRemoteSwitches({
        edition: editionWith(true),
        states: switchStatesOf(editionWith(true)),
        facts: readerFacts,
        clock: fakeClock().clock,
        backend: unreachableBackend(),
        userState,
        schedule: (run) => {
          run();
          return () => undefined;
        },
        random: randomOf(0),
      });
      const { entries } = await openLiveEntries({
        content: openContent(),
        edition: remote.edition,
        userState,
      });

      expect((await entries.eligible()).idioms).toEqual([]);
      expect(entriesOf(await entries.eligibleOfKind('idiom'))).toEqual([]);
    });

    it('leave out every Hidden Entry, read afresh on every call', async () => {
      const { entries, hiddenEntries } = await openOver({});
      await hiddenEntries.hide('w_talkative');
      await hiddenEntries.hide('c_chatty');
      await hiddenEntries.hide('i_lazy');

      expect(await entries.eligible()).toEqual({
        words: ['w_always', 'w_plain'],
        corrections: ['c_always'],
        idioms: ['i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
      expect(entriesOf(await entries.eligibleOfKind('idiom'))).toEqual([idioms[1]]);

      await hiddenEntries.restore('w_talkative');

      expect(await entries.eligible()).toEqual({
        words: ['w_always', 'w_talkative', 'w_plain'],
        corrections: ['c_always'],
        idioms: ['i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
    });

    it('are only the Words and the Corrections of the Categories in the Mix, Category by Category in the Language Pack order, and Corrections only while in the Mix', async () => {
      const port = createMemoryUserStatePort();
      /** Each Category the Entries asked the Language Pack for, with its kind, in order. */
      const asked: string[] = [];
      const content = createMemoryContentPort({
        categories: [
          { id: 'nature', displayName: 'Nature', description: 'Nature.', tone: 'loud' },
          { id: 'speech', displayName: 'Speech', description: 'Speech.', tone: 'loud' },
          { id: 'crafts', displayName: 'Crafts', description: 'Crafts.', tone: 'loud' },
        ],
        words,
        corrections,
        idioms,
        synonymRows,
        tips,
      });
      const { entries, mix } = await openLiveEntries({
        content: {
          ...content,
          listIds(kind: EntryKind, categoryId?: string) {
            if (categoryId === undefined) return content.listIds(kind);
            if (kind !== 'word' && kind !== 'correction')
              throw new Error(`${kind} has no Category`);
            asked.push(`${kind} ${categoryId}`);
            return content.listIds(kind, categoryId);
          },
        },
        edition: editionWith(true),
        userState: await openUserState({ port }),
      });

      expect(await entries.eligible()).toEqual({
        words: ['w_plain', 'w_always', 'w_talkative'],
        corrections: ['c_always', 'c_chatty'],
        idioms: ['i_lazy', 'i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
      // The Mix opens over every Category with a live Entry, so each is asked for once.
      expect(new Set(asked).size).toBe(asked.length);
      expect(asked).toEqual(
        expect.arrayContaining(['word nature', 'word speech', 'correction everyday']),
      );

      await mix.takeOut('nature');
      await mix.setKind('correction', false);

      expect(await entries.eligible()).toEqual({
        words: ['w_always', 'w_talkative'],
        corrections: [],
        idioms: ['i_lazy', 'i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
    });

    it('hold the Idioms only while they are in the Mix, and say when they are out', async () => {
      const { mix, entries } = await openOver({ 'mix.idioms': false });

      expect((await entries.eligible()).idioms).toEqual([]);
      expect(await entries.eligibleOfKind('idiom')).toEqual({ refusal: 'idioms-out-of-mix' });

      await mix.setKind('idiom', true);

      expect((await entries.eligible()).idioms).toEqual(['i_lazy', 'i_place']);
      expect(entriesOf(await entries.eligibleOfKind('idiom'))).toEqual(idioms.slice(0, 2));
    });

    it('say that Idioms are out of the Mix whether or not the Edition turns them on', async () => {
      const { entries } = await openOver({ 'mix.idioms': false }, editionWith(true, false));

      expect(await entries.eligibleOfKind('idiom')).toEqual({ refusal: 'idioms-out-of-mix' });
    });

    it('hold Idioms by the Edition default Mix until the user chooses', async () => {
      const edition = {
        ...editionWith(true),
        userSettingDefaults: {
          ...editionWith(true).userSettingDefaults,
          mix: {
            categoryIds: 'all' as const,
            correctionCategoryIds: 'all' as const,
            kinds: { correction: true, idiom: false, synonymRow: true, tip: true },
          },
        },
      };
      const { entries } = await openOver({}, edition);

      expect(await entries.eligibleOfKind('idiom')).toEqual({ refusal: 'idioms-out-of-mix' });
    });

    it('hold no Word above the Rarity Range, and leave Corrections, Idioms, Synonym Rows and Tips untouched by it', async () => {
      const edition = { ...editionWith(true), isFeatureEnabled: () => true };
      const { entries } = await openOver({ 'settings.rarityRange': { from: 1, to: 2 } }, edition);

      expect(await entries.eligible()).toEqual({
        words: ['w_always', 'w_talkative'],
        corrections: ['c_always', 'c_chatty'],
        idioms: ['i_lazy', 'i_place'],
        synonymRows: ['r_walk'],
        tips: ['t_comma'],
      });
    });

    describe.each([
      { feature: 'synonymRows', kind: 'synonymRow', record: 'mix.synonymRows', id: 'r_walk' },
      { feature: 'tips', kind: 'tip', record: 'mix.tips', id: 't_comma' },
    ] as const)('of the kind $feature', ({ feature, kind, record, id }) => {
      it('hold the live ones while the kind is in the Mix, and none while it is out', async () => {
        const { mix, entries } = await openOver({ [record]: false });

        expect((await entries.eligible())[feature]).toEqual([]);

        await mix.setKind(kind, true);

        expect((await entries.eligible())[feature]).toEqual([id]);
      });

      it('hold none by the Edition default Mix until the user chooses, then follow the choice', async () => {
        const edition = editionWith(true);
        const { mix, entries } = await openOver(
          {},
          {
            ...edition,
            userSettingDefaults: {
              ...edition.userSettingDefaults,
              mix: {
                ...edition.userSettingDefaults.mix,
                kinds: { ...edition.userSettingDefaults.mix.kinds, [kind]: false },
              },
            },
          },
        );

        expect((await entries.eligible())[feature]).toEqual([]);

        await mix.setKind(kind, true);

        expect((await entries.eligible())[feature]).toEqual([id]);
      });

      it('hold none when the Edition turns the kind off, even in the Mix', async () => {
        const { entries } = await openOver({ [record]: true }, editionWith(true, true, [feature]));

        expect((await entries.eligible())[feature]).toEqual([]);
      });

      it('hold none when the kind is turned off remotely, by the answer the device kept', async () => {
        const port = createMemoryUserStatePort();
        const userState = await openUserState({ port });
        await port.write(
          new Map([
            [
              'edition.switches',
              JSON.stringify({
                rules: [{ id: 'kill', feature: feature, verdict: 'off', targets: {} }],
                minimums: {},
                etag: '"kill"',
                clockOffsetMs: 0,
              }),
            ],
          ]),
        );
        const remote = await openRemoteSwitches({
          edition: editionWith(true),
          states: switchStatesOf(editionWith(true)),
          facts: readerFacts,
          clock: fakeClock().clock,
          backend: unreachableBackend(),
          userState,
          schedule: (run) => {
            run();
            return () => undefined;
          },
          random: randomOf(0),
        });
        const { entries } = await openLiveEntries({
          content: openContent(),
          edition: remote.edition,
          userState,
        });

        expect((await entries.eligible())[feature]).toEqual([]);
      });

      it('leave out a Hidden one, and hold it again once unhidden', async () => {
        const { hiddenEntries, entries } = await openOver({
          [`hidden.${id}`]: '2026-10-26T06:00:00.000Z',
        });

        expect((await entries.eligible())[feature]).toEqual([]);

        await hiddenEntries.restore(id);

        expect((await entries.eligible())[feature]).toEqual([id]);
      });
    });

    it('are none in an empty Language Pack', async () => {
      const entries = createEntries({
        content: createMemoryContentPort(),
        edition: editionWith(true),
        comparison: testComparison,
        choices: EVERYTHING_IN,
      });

      expect(await entries.eligible()).toEqual({
        words: [],
        corrections: [],
        idioms: [],
        synonymRows: [],
        tips: [],
      });
    });
  });

  describe('by id', () => {
    it('gives any Word, Correction or Idiom, a Retired one included, so kept Entries stay reachable', async () => {
      const entries = open();

      expect(await entries.get('w_talkative')).toEqual(talkative);
      expect(await entries.get('c_chatty')).toEqual(chatty);
      expect(await entries.get('i_lazy')).toMatchObject({ kind: 'idiom', id: 'i_lazy' });
      expect(await entries.get('w_gone')).toMatchObject({ retired: true });
      expect(await entries.get('c_old')).toMatchObject({ retired: true });
      expect(await entries.get('i_old')).toMatchObject({ retired: true });
    });

    it('gives a Correction the user keeps even when the Edition turns Corrections off', async () => {
      expect(await open({ correctionsSwitch: false }).get('c_chatty')).toEqual(chatty);
    });

    it('gives nothing for an unknown id', async () => {
      expect(await open().get('w_missing')).toBeUndefined();
    });

    it('gives many Entries at once as it gives each, leaving an unknown id out', async () => {
      const entries = open({ correctionsSwitch: false });
      const many = [
        'w_talkative',
        'c_chatty',
        'i_old',
        'w_gone',
        'c_old',
        'w_missing',
        'w_talkative',
      ];

      const found = await entries.getMany(many);

      expect([...found.keys()].toSorted()).toEqual([
        'c_chatty',
        'c_old',
        'i_old',
        'w_gone',
        'w_talkative',
      ]);
      for (const [id, entry] of found) expect(entry).toEqual(await entries.get(id));
      expect(await entries.getMany([])).toEqual(new Map());
    });

    it('reads one Entry of any kind, or many, in one read of the Language Pack', async () => {
      const counted = countingReads(openContent());
      const entries = createEntries({
        content: counted.content,
        edition: editionWith(true),
        comparison: testComparison,
        choices: EVERYTHING_IN,
      });

      await entries.get('i_lazy');
      expect(counted.reads()).toBe(1);

      await entries.getMany(['w_always', 'w_talkative', 'w_gone', 'c_chatty', 'c_old', 'i_old']);
      expect(counted.reads()).toBe(2);
    });
  });

  describe('links', () => {
    it('name the live Words that link the Entries: by a Correction or as a Synonym Row’s member', async () => {
      const member = (text: string, wordId?: string) => ({ text, stress: [0], wordId });
      const linkingRow = (id: string, retired = false): SynonymRow => ({
        ...synonymRow(id, retired),
        members: [
          member('плейн', 'w_plain'),
          member('ґон', 'w_gone'),
          member('нема', 'w_missing'),
          member('сам'),
        ],
      });
      const entries = createEntries({
        content: createMemoryContentPort({
          categories,
          words,
          corrections,
          idioms,
          synonymRows: [linkingRow('r_link'), linkingRow('r_gone', true)],
          tips,
        }),
        edition: editionWith(true),
        comparison: testComparison,
        choices: EVERYTHING_IN,
      });

      expect(await entries.wordsLinking(['r_link'])).toEqual(new Set(['w_plain']));
      expect(await entries.wordsLinking(['c_always'])).toEqual(
        new Set(['w_always', 'w_talkative']),
      );
      expect(await entries.wordsLinking(['r_gone', 'w_plain', 'i_lazy', 'x_missing'])).toEqual(
        new Set(),
      );
      expect(await entries.wordsLinking([])).toEqual(new Set());
    });

    it('read the Lemmas of the Language Pack once for every Synonym, and again for new Entries', async () => {
      const memory = openContent();
      const listLemmas = vi.fn(() => memory.listLemmas());
      const openOnPack = () =>
        createEntries({
          content: { ...memory, listLemmas },
          edition: editionWith(true),
          comparison: testComparison,
          choices: EVERYTHING_IN,
        });
      const entries = openOnPack();
      expect(listLemmas).not.toHaveBeenCalled();

      expect(
        await Promise.all([talkative.lemma, 'немає'].map((text) => entries.wordIdOfLemma(text))),
      ).toEqual([talkative.id, undefined]);
      expect(await entries.wordIdOfLemma(talkative.lemma)).toBe(talkative.id);
      expect(listLemmas).toHaveBeenCalledTimes(1);

      // A Patch makes new Entries.
      await openOnPack().wordIdOfLemma(talkative.lemma);
      expect(listLemmas).toHaveBeenCalledTimes(2);
    });

    it('lead from a Word to its live Corrections in its order, past Retired and missing ones', async () => {
      expect(ids(await open().linkedCorrections(talkative))).toEqual(['c_chatty', 'c_always']);
    });

    it('lead from a Word to no Correction when the Edition turns Corrections off', async () => {
      const entries = open({ correctionsSwitch: false });

      expect(await entries.linkedCorrections(talkative)).toEqual([]);
    });

    it('lead from a Word to no Correction while Corrections are out of the Mix, and back when they return', async () => {
      const { entries, mix } = await openLiveEntries({
        content: createMemoryContentPort({ words: [talkative], corrections: [chatty, always] }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_chatty', 'c_always']);

      await mix.setKind('correction', false);
      expect(await entries.linkedCorrections(talkative)).toEqual([]);

      await mix.setKind('correction', true);
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_chatty', 'c_always']);
    });

    it('lead from a Word past a Hidden Correction, and to it again once unhidden', async () => {
      const { entries, hiddenEntries } = await openLiveEntries({
        content: createMemoryContentPort({ words: [talkative], corrections: [chatty, always] }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });

      await hiddenEntries.hide('c_chatty');
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_always']);

      await hiddenEntries.restore('c_chatty');
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_chatty', 'c_always']);
    });

    it('lead from a Word past a Correction of a Category of Corrections out of the Mix, and to it again once it is back', async () => {
      const office: Correction = { ...always, categoryId: 'office' };
      const { entries, mix } = await openLiveEntries({
        content: createMemoryContentPort({ words: [talkative], corrections: [chatty, office] }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });

      await mix.takeOut('everyday', 'correction');
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_always']);

      await mix.putBack('everyday', 'correction');
      expect(ids(await entries.linkedCorrections(talkative))).toEqual(['c_chatty', 'c_always']);
    });

    it('lead from a Word to exactly the Corrections `eligible` holds: a Retired one, one of a Category out of the Mix, a Hidden one or one of the kind out of the Mix is out of both', async () => {
      const office: Correction = { ...always, categoryId: 'office' };
      const { entries, mix, hiddenEntries } = await openLiveEntries({
        content: createMemoryContentPort({
          words: [talkative],
          corrections: [chatty, office, correction('c_old', true)],
        }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });
      /** The Corrections `eligible` holds and those the Word links, read together. */
      const both = async () => {
        const [{ corrections }, linked] = await Promise.all([
          entries.eligible(),
          entries.linkedCorrections(talkative),
        ]);
        return { eligible: corrections, linked: ids(linked) };
      };
      const all = ['c_chatty', 'c_always'];

      // The Word links Retired `c_old` too: live is the first reason.
      expect(await both()).toEqual({ eligible: all, linked: all });

      await mix.takeOut('office', 'correction');
      expect(await both()).toEqual({ eligible: ['c_chatty'], linked: ['c_chatty'] });

      await hiddenEntries.hide('c_chatty');
      expect(await both()).toEqual({ eligible: [], linked: [] });

      await mix.putBack('office', 'correction');
      await hiddenEntries.restore('c_chatty');
      expect(await both()).toEqual({ eligible: all, linked: all });

      await mix.setKind('correction', false);
      expect(await both()).toEqual({ eligible: [], linked: [] });
    });

    it('lead from a Word to no Synonym Row while Synonym Rows are out of the Mix, and back when they return', async () => {
      const row = synonymRow('r_talk');
      const linking: SynonymRow = {
        ...row,
        members: [{ text: 'балакучий', stress: [3], wordId: 'w_talkative' }, ...row.members],
      };
      const { entries, mix } = await openLiveEntries({
        content: createMemoryContentPort({ words: [talkative], synonymRows: [linking] }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });
      expect((await entries.linkingSynonymRow(talkative))?.id).toBe('r_talk');

      await mix.setKind('synonymRow', false);
      expect(await entries.linkingSynonymRow(talkative)).toBeUndefined();

      await mix.setKind('synonymRow', true);
      expect((await entries.linkingSynonymRow(talkative))?.id).toBe('r_talk');
    });

    it('lead from a Word to the first Synonym Row that is not Hidden, and to none while every linking row is', async () => {
      const linking = (id: string): SynonymRow => {
        const row = synonymRow(id);
        return {
          ...row,
          members: [{ text: 'балакучий', stress: [3], wordId: 'w_talkative' }, ...row.members],
        };
      };
      const { entries, hiddenEntries } = await openLiveEntries({
        content: createMemoryContentPort({
          words: [talkative],
          synonymRows: [linking('r_talk'), linking('r_chat')],
        }),
        edition: editionWith(true),
        userState: await openUserState({ port: createMemoryUserStatePort() }),
      });
      expect((await entries.linkingSynonymRow(talkative))?.id).toBe('r_talk');

      await hiddenEntries.hide('r_talk');
      expect((await entries.linkingSynonymRow(talkative))?.id).toBe('r_chat');

      await hiddenEntries.hide('r_chat');
      expect(await entries.linkingSynonymRow(talkative)).toBeUndefined();

      await hiddenEntries.restore('r_talk');
      expect((await entries.linkingSynonymRow(talkative))?.id).toBe('r_talk');
    });

    it('lead from a Retired Word to its live Corrections, so a kept Word keeps its links', async () => {
      expect(ids(await open().linkedCorrections(gone))).toEqual(['c_always']);
    });
  });
});
