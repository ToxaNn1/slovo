import { anagramMode } from './game/anagram-mode';
import { anglicismMode } from './game/anglicism-mode';
import { buildIdiomMode } from './game/build-idiom-mode';
import { byLettersMode } from './game/by-letters-mode';
import { correctionMode } from './game/correction-mode';
import { fillGapMode } from './game/fill-gap-mode';
import type { GameMode } from './game/game-mode';
import { guessWord } from './game/guess-word';
import { idiomMeaningMode } from './game/idiom-meaning-mode';
import { originMode } from './game/origin-mode';
import { pairsMode } from './game/pairs-mode';
import { stressMode } from './game/stress-mode';
import { survivalMode } from './game/survival-mode';
import { synonymsMode } from './game/synonyms-mode';
import { timedMode } from './game/timed-mode';
import { typeWordMode } from './game/type-word-mode';
import { wordDefinitionMode } from './game/word-definition-mode';

/**
 * The Core's own Game Modes, registered through the same Extension Point as an
 * Edition's, in the order the mode screen lists them within a group.
 */
export const coreGameModes: readonly GameMode[] = [
  guessWord,
  correctionMode,
  stressMode,
  pairsMode,
  anagramMode,
  byLettersMode,
  typeWordMode,
  originMode,
  anglicismMode,
  wordDefinitionMode,
  synonymsMode,
  fillGapMode,
  idiomMeaningMode,
  buildIdiomMode,
  survivalMode,
  timedMode,
];
