import type { Register } from '@slovo/contracts';

/** What a Word Chip on a Word's card names: a register label by its own kind. */
export type WordChipKind = Register | 'category' | 'partOfSpeech' | 'synonym';

/** What the card does about its Chip hop now. */
export type ChipHop =
  /** Ask again after this many milliseconds of rest. */
  | { readonly kind: 'wait'; readonly ms: number }
  /** Hop one chip of this kind. */
  | { readonly kind: 'hop'; readonly chip: WordChipKind }
  /** No hop for the rest of this visit. */
  | { readonly kind: 'none' };

/** How long a card rests before a chip hops. */
const REST_MS = 1000;

/** The kinds that hop, the first one present first. */
const HOPPABLE: readonly WordChipKind[] = ['dialectal', 'archaic', 'category', 'synonym'];

/** How many opened Word Chips show that the reader knows them, so hops turn rare. */
export const OPENED_ENOUGH = 3;

/** The share of cards with a hop once the reader knows the chips. */
const RARE_SHARE = 0.2;

/** Decides the Chip hop of a Word's card on screen: at most one chip, once a visit (ADR 0246). */
export function chipHop({
  chips,
  last,
  opened,
  restedMs,
  busy,
  hoppedThisVisit,
  reduceMotion,
  roll,
}: {
  /** The kinds of the chips on screen, in any order. */
  chips: readonly WordChipKind[];
  /** The kind that hopped last in this app run, on any card. */
  last: WordChipKind | undefined;
  /** How many Word Chips were opened on this device. */
  opened: number;
  /** How long the card has been at rest since it came or was last busy. */
  restedMs: number;
  /** Whether a touch, a scroll, a Recording or a sheet holds the rest back. */
  busy: boolean;
  /** Whether a chip hopped in this visit of the card, a hop a touch cut short included. */
  hoppedThisVisit: boolean;
  reduceMotion: boolean;
  /** A number from 0 up to 1, drawn once for a visit of the card. */
  roll: number;
}): ChipHop {
  const hoppable = HOPPABLE.filter((kind) => chips.includes(kind));
  const chip = hoppable.find((kind) => kind !== last) ?? hoppable[0];
  const isRareMiss = opened >= OPENED_ENOUGH && roll >= RARE_SHARE;
  if (chip === undefined || hoppedThisVisit || reduceMotion || isRareMiss) return { kind: 'none' };
  if (busy) return { kind: 'wait', ms: REST_MS };
  if (restedMs < REST_MS) return { kind: 'wait', ms: REST_MS - restedMs };
  return { kind: 'hop', chip };
}
