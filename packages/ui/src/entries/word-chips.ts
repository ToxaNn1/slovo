import type { WordChipKind } from '@slovo/core';
import type { Register } from '@slovo/contracts';
import { createContext, useContext, type ReactNode } from 'react';
import type { HostInstance } from 'react-native';

/** A Word Chip of a Word's card, which turns the card to its Card back. */
export type WordChip =
  | { readonly kind: 'category' }
  | { readonly kind: 'partOfSpeech' }
  | { readonly kind: 'register'; readonly register: Register }
  /** A Synonym as the card writes it, and its Word when SLOVO has one. */
  | { readonly kind: 'synonym'; readonly text: string; readonly wordId: string | undefined };

/** What a Card back asks of the card it is on. */
export interface CardBackCalls {
  /** Turns the card back to its front. */
  readonly onBack: () => void;
  /** Opens a Word as the card's own links do; none where they open nothing. */
  readonly onOpenWord: ((wordId: string) => void) | undefined;
}

/**
 * The Word Chips of a Word's card while `wordChips` is on, as the app gives
 * them: what each Card back shows and what the Chip hop goes by.
 */
export interface WordChipsSlot {
  /** The Card back of a chip, a `WordChipBack` with the data the phone holds. */
  readonly renderBack: (chip: WordChip, calls: CardBackCalls) => ReactNode;
  /** A chip turned the card. */
  readonly onOpened: () => void;
  /** Whether a Synonym SLOVO has no Word for can be written down as an Own Word; else it is no chip. */
  readonly ownWords: boolean;
  readonly hop: {
    /** How many chips were opened on this device; none till it is read. */
    readonly opened: number | undefined;
    /** A Recording plays, or the screen is not the one in front. */
    readonly held: boolean;
    /** The kind that hopped last in this app run, kept by every card together. */
    readonly last: { current: WordChipKind | undefined };
    /** A number from 0 up to 1, drawn once a visit. */
    readonly roll: () => number;
  };
}

/** How a chip shows that it answers a tap: it hops, or under Reduce Motion lights up in place. */
export type ChipSignal = 'hop' | 'glow';

/** The Word Chips as each chip on the card reads them. */
export interface WordChipsOnCard {
  readonly ownWords: boolean;
  /** Turns the card to the chip's back; `opener` takes VoiceOver again once the card is turned back. */
  readonly open: (chip: WordChip, opener: HostInstance | undefined) => void;
  /** Counts a chip among those drawn, until the function it gives is called. */
  readonly join: (chip: WordChip) => () => void;
  readonly signalled: { readonly key: string; readonly signal: ChipSignal } | undefined;
}

export const WordChipsContext = createContext<WordChipsOnCard | undefined>(undefined);

/** The Word Chips of the card; none on a card that has none, whose labels stay plain. */
export function useWordChips(): WordChipsOnCard | undefined {
  return useContext(WordChipsContext);
}

/** The card's turn to a Card back, as the parts that turn read it. */
export interface CardTurnState {
  /** The chip whose back shows; none while the front does. */
  readonly chip: WordChip | undefined;
  /** Neither a Card back nor the turn from it shows. */
  readonly frontUp: boolean;
  readonly close: () => void;
  /** The card is turned back: VoiceOver goes to the chip that turned it. */
  readonly onTurnedBack: () => void;
  readonly renderBack: WordChipsSlot['renderBack'];
}

export const CardTurnContext = createContext<CardTurnState | undefined>(undefined);

/** Whether a Card back shows, so the card takes no Knowledge Mark. */
export function useCardTurned(): boolean {
  return useContext(CardTurnContext)?.chip !== undefined;
}

/** Whether the card shows its front alone, the turn back to it over. */
export function useCardFrontUp(): boolean {
  return useContext(CardTurnContext)?.frontUp ?? true;
}

/** Tells one chip of a card from another. */
export function chipKey(chip: WordChip): string {
  switch (chip.kind) {
    case 'register':
      return `register-${chip.register}`;
    case 'synonym':
      return `synonym-${chip.text}`;
    default:
      return chip.kind;
  }
}

/** The kind the Chip hop knows a chip by: a register label by its own. */
export function chipKindOf(chip: WordChip): WordChipKind {
  return chip.kind === 'register' ? chip.register : chip.kind;
}
