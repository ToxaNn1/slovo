import type { Rarity, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import { nearOwnWord } from '../own-words/near-own-word';
import type { OwnWord } from '../own-words/own-words';
import type { TextComparison } from '../text/text-comparison';
import { ROUND_OPTIONS, type GameMode, type GridPair } from './game-mode';
import { fitsDefinitionOf } from './guess-word';
import { leastRareFirst, withinTop } from './rarity-ramp';
import { shuffled } from '../shuffled';

/**
 * The Words that may share a grid with the answer, best first: those no rarer
 * than the Game wants there, then the rarer ones, and in both the Words of
 * the answer's part of speech before the others, each group kept in the
 * Game's order so that the Words it would ask next, the weak ones at their
 * places, come first.
 */
function gridOrder(answer: Word, others: readonly Word[], top: Rarity): Word[] {
  const byPartOfSpeech = (words: readonly Word[]) => [
    ...words.filter((word) => word.partOfSpeech === answer.partOfSpeech),
    ...words.filter((word) => word.partOfSpeech !== answer.partOfSpeech),
  ];
  return [
    ...byPartOfSpeech(others.filter((word) => withinTop(word, top))),
    ...leastRareFirst(byPartOfSpeech(others.filter((word) => !withinTop(word, top)))),
  ];
}

const isWord = (entry: AskableEntry): entry is Word => entry.kind === 'word';

/** A Word's pair: its Lemma with Stress and its primary Definition; its sheet shows its first Example, if any. */
function pairOf(word: Word): GridPair {
  const option = { text: renderStress(word), stressedVowels: stressedVowelsOf(word) };
  return {
    entry: word,
    word: option,
    definition: word.primaryDefinition,
    sheet: { answer: option, example: word.examples[0] },
  };
}

/** The longest meaning of an Own Word a cell of the grid has room for, in characters. */
const OWN_WORD_MEANING_LIMIT = 140;
/** The longest single word of an Own Word a cell still shows at a size that reads, in characters: a cell never breaks a word. */
const OWN_WORD_WIDEST_LIMIT = 16;

const lengthOf = (text: string) => Array.from(text).length;

/** Whether a cell of the grid has room for the Own Word's text and another for its meaning. */
const fitsCells = ({ text, meaning }: OwnWord) =>
  lengthOf(meaning) <= OWN_WORD_MEANING_LIMIT &&
  text.split(' ').every((word) => lengthOf(word) <= OWN_WORD_WIDEST_LIMIT);

/** An Own Word's pair: its text and its meaning, as the reader wrote them. */
function ownPairOf(word: OwnWord): GridPair {
  const option = { text: word.text, stressedVowels: [] };
  return {
    entry: word,
    word: option,
    definition: word.meaning,
    sheet: { answer: option, example: undefined },
  };
}

/**
 * The first of the Own Words that may share the grid with its Words: its
 * text and meaning fit a cell, no Word there may be its synonym
 * (`nearOwnWord`) and none has its meaning, so each still has one right match.
 */
function ownWordFor(
  grid: readonly Word[],
  ownWords: readonly OwnWord[],
  comparison: TextComparison,
): OwnWord | undefined {
  const keyOf = (text: string) => comparison.key(text, 'definition');
  return ownWords.find((own) => {
    if (!fitsCells(own)) return false;
    const near = nearOwnWord(own, [], comparison);
    const meaning = keyOf(own.meaning);
    return !grid.some(
      (word) =>
        near(word) ||
        [word.primaryDefinition, ...word.extraDefinitions].some((text) => keyOf(text) === meaning),
    );
  });
}

/**
 * «Пари», the Core's pairs mode, on when the Edition turns it on:
 * a Round is a grid of up to 4 Words and their primary Definitions, each
 * shuffled apart, whose every pair is a Round of its own, so that a Game's 15
 * Rounds are grids of 4, 4, 4 and 3 pairs. A grid holds at least 2 pairs and
 * never leaves a single Round to the Game, which would make a grid of one
 * pair: with 5 Rounds left it holds 3, and when too few Words may share it
 * there is no grid about the answer. A grid holds the answer and the
 * Words the Game would ask next. First come the ones the reader is weak on
 * whose places the grid reaches; one of them that may not sit in the grid
 * gives its place to the next weak one and moves to a later grid. Then comes a
 * weak one that may not share a grid with another still to come, ahead of its
 * place, so that the two never meet at the Game's last grid, which neither
 * could leave. Then come the Words no rarer than the Game wants there (`top`),
 * those of the answer's part of speech first, then the rarer ones. No two Words of a grid share a Lemma, none fits the primary
 * Definition of another by one of its own Definitions, primary or extra, and
 * no two are synonyms, so each Word
 * has one right Definition. A wrong pair costs a Life and marks Unknown the Word tapped,
 * whose Definition was matched wrongly. Each pair's sheet shows its Word and
 * the Word's first Example, if it has one.
 *
 * With Own Words on in Games, a grid with a place left after the weak ones
 * holds one of them, in place of the last other Word. It is the only mode that
 * asks them: every other needs what an Own Word has not, such as Stress,
 * forms, synonyms or checked Distractors.
 */
export const pairsMode: GameMode = {
  id: 'pairs',
  group: 'meaning',
  entryKind: 'word',
  isOn: (edition) => edition.isFeatureEnabled('gamePairs'),
  buildRound({ answer, next, weakNext, ownWords = [], upTo, top = 5, random, comparison }) {
    if (answer.kind !== 'word') return undefined;
    /**
     * Whether the two Words may not share a grid: they share a Lemma, or
     * either fits the other's Definition, so a pair would have two right matches.
     */
    const apart = (one: Word, other: Word) =>
      one.lemma === other.lemma ||
      fitsDefinitionOf(comparison, one, other) ||
      fitsDefinitionOf(comparison, other, one);
    const size = Math.min(ROUND_OPTIONS, upTo);
    const words = next.filter(isWord);
    // The grid's places after the answer's are those of the first Words the Game would ask next.
    const due = words.slice(0, size - 1).filter(({ id }) => weakNext.has(id));
    const later = words.slice(size - 1).filter(({ id }) => weakNext.has(id));
    const grid = [answer];
    /** Puts in the grid, in order, the Words that may sit in it, while it has places and until it has `enough`. */
    function take(candidates: readonly Word[], enough = () => false): void {
      for (const word of candidates) {
        if (grid.length >= size || enough()) return;
        if (!grid.some((placed) => apart(placed, word))) grid.push(word);
      }
    }
    take(due);
    take(later, () => grid.length > due.length);
    take(
      later.filter((word) =>
        [...due, ...later].some((other) => other !== word && apart(word, other)),
      ),
    );
    // The last other Word gives its place to an Own Word that may stand with the rest.
    const weakest = grid.length;
    take(gridOrder(answer, words, top));
    const kept = grid.length === size && weakest < size ? grid.slice(0, -1) : grid;
    const own = kept.length < size ? ownWordFor(kept, ownWords, comparison) : undefined;
    const pairs = own === undefined ? grid.map(pairOf) : [...kept.map(pairOf), ownPairOf(own)];
    // A grid that would leave a single Round gives its last place to a later grid.
    if (upTo - pairs.length === 1) pairs.pop();
    if (pairs.length < 2) return undefined;
    const places = pairs.map((_, place) => place);
    return {
      form: 'pairs',
      prompt: '',
      pairs,
      wordOrder: shuffled(places, random),
      definitionOrder: shuffled(places, random),
    };
  },
};
