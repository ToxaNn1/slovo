import type { GameMode } from './game-mode';
import { eligibleWordsOf, picksAsk } from './guess-word';
import { asksWordMeaning, wordMeaningRound } from './word-meaning';

/**
 * «Значення слова», the Core's Lemma → Definition mode: a Round is the Word
 * Meaning question's (see `wordMeaningRound`), the Word's Lemma asked by its
 * meaning and four Definitions, its own among them, each Word's Short
 * Definition or else its primary one. It asks only the Words the Word Meaning
 * question asks (`asksWordMeaning`): one of an open class whose shown
 * Definition holds neither its Lemma nor its root. Its own id, so Analytics
 * never mix it with the Word Meaning question of the Quick Question.
 */
export const wordDefinitionMode: GameMode = {
  id: 'word-definition',
  group: 'meaning',
  entryKind: 'word',
  isOn: (edition) => edition.isFeatureEnabled('gameWordDefinition'),
  asks: (entry) => entry.kind === 'word' && picksAsk(entry),
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind !== 'word' || !asksWordMeaning(answer, comparison)) return undefined;
    const { words } = eligibleWordsOf(comparison, eligible);
    return wordMeaningRound({ answer, eligible: words, random, comparison });
  },
};
