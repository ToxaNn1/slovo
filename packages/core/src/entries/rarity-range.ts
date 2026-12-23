import { RarityRangeSchema, type EntryKind, type Rarity, type RarityRange } from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import type { ReadsAgain } from '../read-again';
import { createInTurn, createSubscribers } from '../in-turn';
import type { Subject } from '../subject';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

const { rarityRange: record } = userStateRecords;

/** The lowest rarity, the bottom of «від 1 до 5». */
export const LOWEST_RARITY: Rarity = 1;

/** The highest rarity, at which every Word is within a Rarity Range from 1. */
const HIGHEST_RARITY: Rarity = 5;

/** The Rarity Range of every Word, «від 1 до 5». */
export const EVERY_RARITY: RarityRange = { from: LOWEST_RARITY, to: HIGHEST_RARITY };

/** What the Rarity Range needs of the Edition: its switches and its default top. */
export type RarityRangeEdition = Pick<Edition, 'isFeatureEnabled' | 'userSettingDefaults'>;

/**
 * The Rarity Range setting (ADR 0156): «Рідкість», «від 1 до 5» to «лише 3»,
 * that every surface obeys: the Feed, the notifications, the widgets, every
 * Game Mode and the Daily Crossword show no Word outside it. The Rarity Test
 * and the onboarding set it through `set` too, from 1.
 */
export interface RarityRangeSetting {
  /**
   * The Rarity Range in force: the user's, or from 1 to the Edition's default
   * top; every rarity while the `rarityCeiling` switch is off.
   */
  readonly state: RarityRange;
  /**
   * Sets the Rarity Range and publishes `eligibility`. A range whose ends are
   * not rarities, whole numbers from 1 to 5, or whose `from` is above its
   * `to`, is skipped, and so is any while the Edition turns the
   * `rarityCeiling` switch off (or a remote switch does).
   */
  set(range: { from: number; to: number }): Promise<void>;
  /** Tells of each change of `state`, after it. */
  subscribe(listener: () => void): () => void;
}

/** Whether a Word of the rarity is within the Rarity Range: the one rule every surface filters by. */
export function withinRarityRange(rarity: Rarity, { from, to }: RarityRange): boolean {
  return from <= rarity && rarity <= to;
}

/**
 * The lowest rarity a Correction is written in: SLOVO teaches no mistake
 * everyone knows, so a write refuses a live Correction of rarity 1 (ADR 0228).
 */
const LOWEST_CORRECTION_RARITY: Rarity = 2;

/**
 * The Rarity Range as it filters an Entry of the kind: as it is, but for a
 * Correction, whose top is lifted to the lowest rarity a Correction is
 * written in, so «лише 1» still holds the Corrections of rarity 2 and no
 * Game Mode of Corrections is left without any (ADR 0217).
 */
export function rarityRangeOfKind(kind: EntryKind, range: RarityRange): RarityRange {
  if (kind !== 'correction' || range.to >= LOWEST_CORRECTION_RARITY) return range;
  return { from: range.from, to: LOWEST_CORRECTION_RARITY };
}

/** Whether the Rarity Range holds every rarity, so filtering by it changes nothing. */
export function holdsEveryRarity({ from, to }: RarityRange): boolean {
  return from === LOWEST_RARITY && to === HIGHEST_RARITY;
}

/**
 * Opens the Rarity Range over the user state for the Core composition: each
 * change publishes `eligibility`, so the Cycle reads the eligible Entries
 * again and the Feed, the plan and the Game follow.
 */
export async function openRarityRange({
  edition,
  userState,
  eligibility,
}: {
  edition: RarityRangeEdition;
  userState: Pick<UserState, 'read' | 'write'>;
  eligibility: Pick<Subject<void>, 'publish'>;
}): Promise<RarityRangeSetting & ReadsAgain> {
  const isOn = () => edition.isFeatureEnabled('rarityCeiling');
  // Every rarity, as before 1.0, while the Edition turns the switch off.
  const read = async () =>
    isOn()
      ? ((await userState.read(record)) ?? {
          from: LOWEST_RARITY,
          to: edition.userSettingDefaults.rarityCeiling,
        })
      : EVERY_RARITY;
  let state = await read();
  const subscribers = createSubscribers();
  const inTurn = createInTurn();

  async function readAgain(): Promise<boolean> {
    const next = await read();
    if (next.from === state.from && next.to === state.to) return false;
    state = next;
    try {
      await eligibility.publish();
    } finally {
      subscribers.tell();
    }
    return true;
  }

  async function set(next: { from: number; to: number }): Promise<void> {
    const range = RarityRangeSchema.safeParse(next);
    if (!range.success || !isOn()) return;
    const kept = range.data;
    if (kept.from === state.from && kept.to === state.to) return;
    await userState.write(record.change(kept));
    state = kept;
    // Eligibility is read again before the subscribers are told, as the Mix
    // does, so a subscriber told of the new range finds it read again.
    try {
      await eligibility.publish();
    } finally {
      subscribers.tell();
    }
  }

  return {
    get state() {
      return state;
    },
    set: (range) => inTurn(() => set(range)),
    readAgain: () => inTurn(readAgain),
    subscribe: subscribers.subscribe,
  };
}
