import type { LanguageTraits, Rarity } from '@slovo/contracts';

import type { RoundForm } from './answer-forms';
import type { Edition } from '../edition/edition';
import type { OwnWord } from '../own-words/own-words';
import type { TextComparison } from '../text/text-comparison';
import type { DistractorTraits } from './distractors/grammar';
import type {
  AskableEntry,
  AskableKind,
  KindRefusal,
  LiveEntries,
  ShownKind,
} from '../entries/entries';
import type { Random } from '../ports';

import type { TextRange } from './answer-form';
export { ROUND_OPTIONS, type AnswerSheet, type RoundOption, type TextRange } from './answer-form';
export type { FixedChip } from './chips-form';

/**
 * What the Game needs to know of the Edition: its Feature Switches, whether
 * it marks Stress and on which vowels, the punctuation an Idiom's expression
 * may hold, and the languages Words come from; an Edition that leaves the last out has no
 * origin languages.
 */
export type GameEdition = Pick<Edition, 'isFeatureEnabled'> &
  Partial<Pick<Edition, 'originLanguages'>> & {
    readonly languageTraits: Pick<LanguageTraits, 'stress' | 'expressionPunctuation'> &
      DistractorTraits;
  };

/**
 * The groups of the mode screen, in the board's order: the leading row,
 * which stands above the others with no title, then the board's four. Which
 * modes are new, and so stand above them all for a while, the shell says.
 */
export const GAME_HUB_GROUPS = ['lead', 'sound', 'meaning', 'letters', 'speed'] as const;

/** The board's group of the mode screen a Game Mode's card stands in. */
export type GameHubGroup = (typeof GAME_HUB_GROUPS)[number];

/**
 * Which label a Round shows over its prompt: the Game Mode's, a Synonym
 * Row's question on its dominant, a Tip's, an Example's with a gap, or the
 * Game Mode's over an Entry's own text whose meaning it asks, which the
 * shell asks as the Edition's «{word}» — це… (spec #1674).
 */
export type RoundLabelKind = 'mode' | 'synonymRow' | 'tip' | 'gap' | 'meaning';

/**
 * How a Game Mode's Rounds are presented, which the shell draws with no
 * knowledge of the mode's id; every look left out is the default.
 */
export interface RoundPresentation {
  /**
   * What heads the question: the Round's label (`label`, the default) or an
   * ink heading of the question's own with no label over it, as «Наголос»
   * does (`ink`).
   */
  readonly head?: 'label' | 'ink';
  /**
   * The face of the question: the large display face up to its length limit
   * and the text face past it (`byLength`, the default), the text face
   * whatever its length, as a Definition or a sentence (`text`), or the
   * display face whatever its length, as the Definition of «Анаграми» (`display`).
   */
  readonly questionFace?: 'byLength' | 'text' | 'display';
  /**
   * The face of the options: the large display face for short ones and the
   * text face for longer ones, by the Round's longest (`byLength`, the
   * default), or the text face whatever their length (`text`), so every
   * Round of a sentence mode reads in one weight.
   */
  readonly optionFace?: 'byLength' | 'text';
  /**
   * How the card shows its prompt: as it is (`plain`, the default), the
   * prompt as a Word on a tile of its own, unmarked (`word`), the marked part
   * named over the prompt as the form it replaces (`instead`), or the marked
   * part alone in the accent (`redMark`). A look that needs a marked part
   * shows the prompt as it is in a Round with none.
   */
  readonly card?: 'plain' | 'word' | 'instead' | 'redMark';
}

/**
 * The form of a Round's answer, which the Game Mode decides: a
 * pick of options, a tap on a vowel, a pair in a pairs grid, chips tapped in
 * order, or typed text, each its own Answer Form. Each form but the pairs
 * grid carries the sheet shown after the answer; a grid carries one per pair.
 */
export type { RoundForm } from './answer-forms';
export type { GridPair } from './pairs-form';

/** A Round as a Game Mode builds it: one prompt with exactly one right answer, in the mode's answer form. */
export type RoundContent = RoundForm & {
  /** What the Round asks, such as a Definition; nothing for a pairs grid. */
  readonly prompt: string;
  /** The part of the prompt to mark, such as a non-standard form in a sentence; nothing to mark when left out. */
  readonly highlight?: TextRange;
  /**
   * The gap in the prompt: the highlight when it stands for the Lemma in an
   * Example, which the shell labels and reads aloud as a gap; none when left out.
   */
  readonly gap?: TextRange;
  /** Which label the Round shows over its prompt: the Game Mode's when left out. */
  readonly labelKind?: RoundLabelKind;
  /** The Definition shown under the prompt, such as a Word's in «Звідки слово»; none when left out. */
  readonly definition?: string;
};

/** What a Game Mode builds a Round from. */
export interface RoundInput {
  /** The Entry the Round asks about, of the mode's kind. */
  readonly answer: AskableEntry;
  /** Every eligible Entry of the kinds the mode asks about, the answer among them: where Distractors come from. */
  readonly eligible: readonly AskableEntry[];
  /**
   * Every live Entry of those kinds, the ones the reader's choices leave out
   * too: never offered, but read where a wrong option must be wrong for
   * certain, such as a synonym only a Synonym Row out of the Mix names. The
   * eligible ones alone when left out.
   */
  readonly live?: LiveEntries | undefined;
  /**
   * The eligible Entries the Game would ask about after the answer, in
   * order, none of them asked yet: where a pairs grid takes its other pairs from.
   */
  readonly next: readonly AskableEntry[];
  /**
   * The ids of the Entries of `next` the Game asks because the reader is weak
   * on them, each at its place there: a Round of several Rounds that reaches
   * such a place takes its Entry before any other.
   */
  readonly weakNext: ReadonlySet<string>;
  /**
   * The reader's Own Words a pairs grid may ask one of beside its Entries,
   * in the order to ask them; none when left out, as in a Quick Question.
   */
  readonly ownWords?: readonly OwnWord[];
  /**
   * The highest rarity the Game wants at this Round, which a pairs grid keeps
   * to while it can; any when left out, as in a Quick Question.
   */
  readonly top?: Rarity;
  /** How many Rounds the content may hold at most, such as the pairs of a grid: the Rounds the Game still plans. */
  readonly upTo: number;
  /** Which Round of the Game the content starts at, from 1, such as a stage of «Вгадай слово». */
  readonly round: number;
  /** The source of every shuffle. */
  readonly random: Random;
  readonly edition: GameEdition;
  /** How the Edition compares text, such as an option with another. */
  readonly comparison: TextComparison;
}

/**
 * A Game Mode, registered through the Core's Extension Point (ADR 0006): the
 * Core's own modes and those an Edition adds are values of this one shape.
 */
export interface GameMode {
  /** Unique among the modes, such as `guess-word`. */
  readonly id: string;
  /** The kind of Entry its Rounds ask about, which its card names and whose refusal it gives. */
  readonly entryKind: ShownKind;
  /** The board's group of the mode screen its card stands in. */
  readonly group: GameHubGroup;
  /**
   * Other kinds of Entry its Rounds may ask about, such as idioms and
   * Synonym Rows in «Вгадай слово»; a kind with no eligible Entry, such as
   * Idioms out of the Mix, leaves the mode asking about the rest.
   */
  readonly alsoAsks?: readonly AskableKind[];
  /**
   * The Lives a Game in the mode starts with: the default Lives (`GAME_LIVES`)
   * when left out, or none, so that a mistake never ends the Game.
   */
  readonly lives?: number | 'none';
  /**
   * How many Rounds a Game in the mode has, which it also needs eligible
   * Entries for: `GAME_ROUNDS` when left out, or none, so that the Game goes
   * on until its Lives run out or the mode has no Round left.
   */
  readonly roundLimit?: number | 'none';
  /**
   * Whether its Rounds take turns between the kinds of Entry it asks about,
   * so each kind gets about an equal share however many of each are
   * eligible; when left out, the kinds come in no order of their own.
   */
  readonly takesTurns?: boolean;
  /**
   * How long a Game in the mode lasts, in milliseconds of play, or what
   * reads it from the Edition at the start of a Game: it ends when they run
   * out, the time in the background left out. No time limit when left out.
   */
  readonly timeLimit?: number | ((edition: GameEdition) => number);
  /**
   * The play time a wrong answer takes, in milliseconds, in a mode with a
   * time limit: taken as its answer banner shows, and once the time left is
   * no more than that, the Game ends as the banner is done. A mistake takes
   * no time when left out.
   */
  readonly mistakeCost?: number;
  /**
   * How long the countdown before every Game in the mode lasts, in
   * milliseconds: its first Round shows, and its clock runs, only after it.
   * It stops as the play time does, in the background and while the Game is
   * held. No countdown when left out, or with no schedule to count by.
   */
  readonly countdown?: number;
  /**
   * Whether an answer moves on to the next Round at once, with no answer
   * sheet and no «Далі»; when left out, the Round waits for «Далі».
   */
  readonly movesOn?: boolean;
  /** How its Rounds are presented; every look the default when left out. */
  readonly presentation?: RoundPresentation;
  /** Whether the Edition turns the mode on; a mode that is off is never on offer. */
  isOn(edition: GameEdition): boolean;
  /**
   * Whether the mode can ask about the eligible Entry at all, such as a Word
   * with an origin in «Звідки слово»: one it can't is never planned, though
   * it stays among the Distractors. Every eligible Entry when left out.
   */
  asks?(entry: AskableEntry, edition: GameEdition): boolean;
  /**
   * The Round that asks about the answer, its options shuffled by the random
   * source; nothing when no fair Round can be made of the eligible Entries.
   */
  buildRound(input: RoundInput): RoundContent | undefined;
}

/**
 * Why a Game Mode can't start: too few eligible Entries of its kind to make 15
 * fair Rounds of, or why no Entry of its kind is eligible, such as Corrections
 * out of the Mix.
 */
export type GameModeRefusal = 'too-few-entries' | KindRefusal;
