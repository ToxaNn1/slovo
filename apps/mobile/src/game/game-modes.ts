import { fill, inMixPlace, type EditionStrings, type MixPlace } from '@slovo/contracts';
import { GAME_HUB_GROUPS, insteadOf, type GameModeOffer, type OfferedBest } from '@slovo/core';
import type { GameHubMark, GameRule } from '@slovo/ui';

import { FLASHCARDS_ROW, NEW_GAMES } from './new-games';

/** The Edition's texts of the Game. */
type GameStrings = EditionStrings['game'];

/** The Edition's texts of every Game Mode, by mode id. */
type GameModesStrings = GameStrings['modes'];

/** The Edition's texts of one Game Mode. */
type GameModeStrings = GameModesStrings[string];

/** What a Game Mode's row on the hub draws, before the reader chooses it: its Entry kind from the offer, its texts from the Edition. */
export interface GameHubModeContent {
  readonly glyph: string;
  readonly title: string;
  readonly line: string;
  /** The Best result, or why the mode can't start; nothing for a mode not played yet. */
  readonly note: string | undefined;
  /** How its node marks it while not chosen. */
  readonly mark: Exclude<GameHubMark, 'chosen'>;
}

/**
 * The Edition's texts of the Game Mode. It throws for a mode the Edition has
 * no texts for, so a mode registered without them never loses its card unseen.
 */
export function gameModeStrings(modes: GameModesStrings, modeId: string): GameModeStrings {
  const strings = modes[modeId];
  if (strings === undefined) {
    throw new Error(`The Edition has no strings for the Game Mode «${modeId}»`);
  }
  return strings;
}

/**
 * The pictures of each mode's rules, in the order of the Edition's lines. The
 * numbers are the ones the lines name; the texts on them are the Edition's.
 */
const rulePictures = (
  strings: GameStrings,
): Readonly<Record<string, readonly GameRule['picture'][]>> => ({
  timed: [
    { kind: 'timeWithoutLives', seconds: 60 },
    { kind: 'pickedWord' },
    { kind: 'timeLost', label: fill(strings.round.timeLost, { seconds: '3' }) },
  ],
});

/** The rules of the Game Mode, each line with its picture; `undefined` for a mode without rules. */
export function gameRules(modeId: string, strings: GameStrings): readonly GameRule[] | undefined {
  const pictures = rulePictures(strings)[modeId];
  return gameModeStrings(strings.modes, modeId).rules?.map((text, index) => ({
    text,
    picture: pictures?.[index],
  }));
}

/**
 * A Game Mode's row on the hub, in the Edition's texts: its one line and
 * its note. A mode that can't start is `locked` and says why («Виправлення
 * вимкнено. …») or, without a reason, «Ще розминається»; a mode played has its
 * record («Рекорд: 12 з 15», «Рекорд: 23»), unless it is nought, and is
 * `played`; else it is `fresh`, with no note. It throws for a mode without texts, or without a
 * text for the reason it can't start. A reason that names where the Mix is
 * reads its version for `mixPlace`.
 */
export function gameHubMode(
  offer: GameModeOffer,
  strings: GameStrings,
  mixPlace: MixPlace,
): GameHubModeContent {
  const { glyph, title, oneLiner } = gameModeStrings(strings.modes, offer.modeId);
  const base = { glyph, title, line: oneLiner };
  if (!offer.canStart) {
    const reason = 'refusal' in offer ? offer.refusal : undefined;
    return { ...base, note: refusalText(offer.modeId, reason, strings, mixPlace), mark: 'locked' };
  }
  if (offer.best === undefined) return { ...base, note: undefined, mark: 'fresh' };
  const note = offer.best.result === 0 ? undefined : recordText(offer.best, strings.hubRow);
  return { ...base, note, mark: 'played' };
}

/** Why the mode can't start, in the Edition's texts, or «Ще розминається» while no reason is known. */
function refusalText(
  modeId: string,
  reason: Extract<GameModeOffer, { refusal: unknown }>['refusal'] | undefined,
  strings: GameStrings,
  mixPlace: MixPlace,
): string {
  if (reason === undefined) return strings.hubRow.warmingUp;
  const text = gameModeStrings(strings.modes, modeId).refusals[reason];
  if (text === undefined) {
    throw new Error(
      `The Edition has no text for why the Game Mode «${modeId}» can't start: «${reason}»`,
    );
  }
  return inMixPlace(text, mixPlace);
}

/** A mode's record on the hub: out of its Round limit («Рекорд: 12 з 15») or bare without one («Рекорд: 23»). */
function recordText(best: OfferedBest, texts: GameStrings['hubRow']): string {
  const n = String(best.result);
  return best.of === undefined
    ? fill(texts.recordCount, { n })
    : fill(texts.record, { n, total: String(best.of) });
}

/**
 * The mode chosen on the hub at first: the first on offer that can start, else
 * the first on offer.
 */
export function firstChosenMode(offers: readonly GameModeOffer[]): string | undefined {
  return (offers.find(({ canStart }) => canStart) ?? offers[0])?.modeId;
}

/**
 * The mode chosen on the hub: the one picked on this visit while on offer;
 * else the one kept from an earlier visit while on offer and able to start;
 * else the first chosen.
 */
export function chosenGameMode(
  offers: readonly GameModeOffer[],
  { picked, kept }: { readonly picked: string | undefined; readonly kept: string | undefined },
): string | undefined {
  if (offers.some(({ modeId }) => modeId === picked)) return picked;
  if (offers.some(({ modeId, canStart }) => modeId === kept && canStart)) return kept;
  return firstChosenMode(offers);
}

/**
 * The toast on a tap of a mode that can't start, in the Edition's texts over
 * the Core's verdict (`insteadOf`). When the reader took the mode's kind out
 * of their Mix, it names that reason in the mode's own text («Виправлення
 * вимкнено. …»), its version for `mixPlace`. Otherwise it names the mode to
 * suggest instead: «Пари» ще розминається. Влучай поки в «Наголос»! for the
 * one the Core suggests first, and in other words («Спробуй поки „Пари“!»)
 * for any other.
 */
export function gameModeToast(
  offer: GameModeOffer,
  offers: readonly GameModeOffer[],
  strings: GameStrings,
  mixPlace: MixPlace,
): string {
  const { mixRefusal, suggested } = insteadOf(offer, offers);
  if (mixRefusal !== undefined) {
    const refusal = gameModeStrings(strings.modes, offer.modeId).refusals[mixRefusal];
    if (refusal !== undefined) return inMixPlace(refusal, mixPlace);
  }
  const titleOf = (modeId: string) => gameModeStrings(strings.modes, modeId).title;
  return fill(suggested.first ? strings.hubToast : strings.hubToastFallback, {
    mode: titleOf(offer.modeId),
    other: titleOf(suggested.modeId),
  });
}

/** A mode's Best result: out of its Round limit («Найкраще: 12 з 15»), or bare without one («Найкраще: 23»). */
export function bestText({ result, of }: OfferedBest, texts: GameStrings['modeBest']): string {
  const n = String(result);
  return of === undefined ? fill(texts.count, { n }) : fill(texts.outOf, { n, total: String(of) });
}

/** A row of the mode screen: a Game Mode on offer, or Flashcards. */
export type GameHubRow =
  | { readonly kind: 'mode'; readonly id: string; readonly offer: GameModeOffer }
  | { readonly kind: 'flashcards'; readonly id: typeof FLASHCARDS_ROW };

/**
 * A group of the mode screen: its title in the Edition's texts, none for the
 * leading rows, the filled tag beside it, for the new games alone, and its rows.
 */
export interface GameHubGroupRows {
  readonly group: 'new' | (typeof GAME_HUB_GROUPS)[number];
  readonly title: string | undefined;
  readonly tag: string | undefined;
  readonly rows: readonly GameHubRow[];
}

/**
 * The mode screen's groups: the new games first, in the order of `newGames`,
 * then the rest, each mode under the group its offer names: the leading rows
 * with no title, closed by Flashcards, then the board's four in the board's
 * order. The modes of a group keep the order they register in; a group with no
 * row is left out.
 */
export function gameHubGroups(
  offers: readonly GameModeOffer[],
  strings: GameStrings,
  {
    flashcards,
    newGames = NEW_GAMES,
  }: { readonly flashcards: boolean; readonly newGames?: readonly string[] },
): GameHubGroupRows[] {
  const modeRow = (offer: GameModeOffer): GameHubRow => ({ kind: 'mode', id: offer.modeId, offer });
  const flashcardsRow: readonly GameHubRow[] = flashcards
    ? [{ kind: 'flashcards', id: FLASHCARDS_ROW }]
    : [];
  const all = [...offers.map(modeRow), ...flashcardsRow];
  const old = all.filter(({ id }) => !newGames.includes(id));
  const groupOf = (row: GameHubRow) => (row.kind === 'mode' ? row.offer.group : 'lead');
  const groups: GameHubGroupRows[] = [
    {
      group: 'new',
      title: strings.groups.new,
      tag: strings.hubRow.newTag,
      rows: newGames.flatMap((game) => all.filter(({ id }) => id === game)),
    },
    ...GAME_HUB_GROUPS.map((group) => ({
      group,
      title: group === 'lead' ? undefined : strings.groups[group],
      tag: undefined,
      rows: old.filter((row) => groupOf(row) === group),
    })),
  ];
  return groups.filter(({ rows }) => rows.length > 0);
}
