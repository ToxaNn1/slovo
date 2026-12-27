import type { IdiomCardModel, SynonymRowCardModel, WordCardModel } from '@slovo/core';
import {
  etymologyParagraphs,
  idiomTabsOf,
  synonymRowPagesOf,
  wordTabsOf,
} from '@slovo/ui/word-tabs';
import { describe, expect, it } from 'vitest';

const bare: WordCardModel = {
  kind: 'word',
  wordId: 'w1',
  lemma: 'meek',
  stressedVowels: [],
  partOfSpeech: 'noun',
  gender: undefined,
  primaryDefinition: 'Quiet and gentle.',
  example: undefined,
  synonyms: [],
  antonyms: [],
  registers: [],
  region: undefined,
  history: undefined,
  categoryId: 'k1',
  categoryName: undefined,
  details: undefined,
  linkedCorrections: [],
  synonymRow: undefined,
  sourceNames: [],
};

const full: WordCardModel = {
  ...bare,
  example: { text: 'A meek reply.', author: 'Author' },
  synonyms: [{ text: 'mild', wordId: undefined }],
  antonyms: ['bold'],
  history: 'Old word.',
  details: {
    etymology: 'From Old Norse.',
    extraDefinitions: ['Submissive.', 'Tame.'],
    examples: [{ text: 'Meek as a lamb.', author: undefined }],
  },
};

describe('wordTabsOf', () => {
  it('gives a full Word the essence, example, links and history tabs in that order', () => {
    expect(wordTabsOf(full).map((tab) => tab.key)).toEqual([
      'essence',
      'example',
      'links',
      'history',
    ]);
  });

  it('lists the other meanings and the Word History in the essence tab, and the etymology alone in the history tab', () => {
    const [essence, , , history] = wordTabsOf(full);
    expect(essence).toEqual({
      key: 'essence',
      meanings: ['Submissive.', 'Tame.'],
      history: 'Old word.',
    });
    expect(history).toEqual({ key: 'history', etymology: ['From Old Norse.'] });
  });

  it('keeps every Example in the example tab and both lists in the links tab', () => {
    const [, example, links] = wordTabsOf(full);
    expect(example).toEqual({
      key: 'example',
      examples: [
        { text: 'A meek reply.', author: 'Author' },
        { text: 'Meek as a lamb.', author: undefined },
      ],
    });
    expect(links).toEqual({
      key: 'links',
      synonyms: [{ text: 'mild', wordId: undefined }],
      antonyms: ['bold'],
    });
  });

  it('drops the tabs with nothing in them', () => {
    expect(wordTabsOf({ ...full, synonyms: [], antonyms: [] }).map((tab) => tab.key)).toEqual([
      'essence',
      'example',
      'history',
    ]);
    expect(wordTabsOf(bare)).toEqual([{ key: 'essence', meanings: [], history: undefined }]);
  });

  it('opens the links tab on antonyms alone and no history tab without an etymology', () => {
    const tabs = wordTabsOf({
      ...full,
      example: undefined,
      details: { etymology: undefined, extraDefinitions: ['Tame.'], examples: [] },
    });
    expect(tabs.map((tab) => tab.key)).toEqual(['essence', 'links']);
  });
});

const bareIdiom: IdiomCardModel = {
  kind: 'idiom',
  idiomId: 'i1',
  expression: 'kick the bucket',
  idiomType: 'idiom',
  primaryDefinition: 'To die.',
  extraDefinitions: [],
  examples: [],
  etymology: undefined,
  sourceNames: ['Dictionary'],
};

describe('idiomTabsOf', () => {
  it('gives essence, origin and example in order for a full Idiom', () => {
    const tabs = idiomTabsOf({
      ...bareIdiom,
      extraDefinitions: ['To give up.'],
      examples: [{ text: 'He kicked the bucket.', author: 'Author' }],
      etymology: 'From the gallows.',
    });

    expect(tabs).toEqual([
      {
        key: 'essence',
        definition: 'To die.',
        meanings: ['To give up.'],
        sourceNames: ['Dictionary'],
      },
      { key: 'origin', etymology: 'From the gallows.' },
      { key: 'example', examples: [{ text: 'He kicked the bucket.', author: 'Author' }] },
    ]);
  });

  it('leaves out origin and example when the Idiom has no origin and no Example', () => {
    expect(idiomTabsOf(bareIdiom).map(({ key }) => key)).toEqual(['essence']);
  });
});

function row(count: number): SynonymRowCardModel {
  return {
    kind: 'synonymRow',
    synonymRowId: 'r1',
    dominant: { text: 'walk', stressedVowels: [], wordId: undefined },
    meaning: 'To move on foot.',
    members: Array.from({ length: count }, (_, index) => ({
      text: `m${String(index)}`,
      stressedVowels: [],
      wordId: undefined,
      shadeNote: undefined,
    })),
    example: undefined,
    sourceNames: [],
  };
}

describe('synonymRowPagesOf', () => {
  it('splits the members into pages of four in the row order, numbered of the whole', () => {
    const pages = synonymRowPagesOf(row(6));

    expect(pages.map(({ key, number, pages: of }) => [key, number, of])).toEqual([
      ['page-1', 1, 2],
      ['page-2', 2, 2],
    ]);
    expect(pages.map(({ members }) => members.map(({ text }) => text))).toEqual([
      ['m0', 'm1', 'm2', 'm3'],
      ['m4', 'm5'],
    ]);
    expect(pages.map(({ firstIndex }) => firstIndex)).toEqual([0, 4]);
  });

  it('keeps four members or fewer on one page', () => {
    expect(synonymRowPagesOf(row(4))).toHaveLength(1);
    expect(synonymRowPagesOf(row(0))).toEqual([
      { key: 'page-1', number: 1, pages: 1, members: [], firstIndex: 0 },
    ]);
  });
});

describe('etymologyParagraphs', () => {
  it('starts a paragraph at each semicolon outside brackets and quotes', () => {
    expect(
      etymologyParagraphs('psl. *sulnice (‹*sŭl(n)-; x); cf. lit. sáulė «id.; tc.»; ie. *sun-.'),
    ).toEqual(['psl. *sulnice (‹*sŭl(n)-; x)', 'cf. lit. sáulė «id.; tc.»', 'ie. *sun-.']);
  });

  it('drops the stray spacing marks and rings below a dump leaves, and keeps the Stress marks', () => {
    // A spacing breve after a letter, a ring below and the deprecated tone mark U+0341.
    expect(etymologyParagraphs('*sa\u0301o\u02D8el-, sul\u0325nice, sa\u0341ule')).toEqual([
      '*s\u00E1oel-, sulnice, s\u00E1ule',
    ]);
  });

  it('keeps a text with no semicolon as one paragraph and drops empty ones', () => {
    expect(etymologyParagraphs('From Old Norse.')).toEqual(['From Old Norse.']);
    expect(etymologyParagraphs('a; ; b;')).toEqual(['a', 'b']);
  });
});
