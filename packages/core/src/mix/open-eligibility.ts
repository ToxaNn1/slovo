import { openHiddenEntries, type HiddenEntries } from './hidden-entries';
import type { Clock, ContentReadPort } from '../ports';
import type { Subject } from '../subject';
import type { ReadsAgain } from '../read-again';
import type { UserState } from '../user-state/user-state';
import { createEntries, type Entries } from '../entries/entries';
import { createEntryRows, type EntryRows } from '../entries/entry-row';
import { openMix, type Mix, type MixEdition } from '../entries/mix';
import {
  openRarityRange,
  type RarityRangeSetting,
  type RarityRangeEdition,
} from '../entries/rarity-range';

/** What decides which Entries are eligible: the Entries and the reader's choices they read. */
export interface Eligibility {
  readonly entries: Entries;
  readonly rows: EntryRows;
  readonly mix: Mix & ReadsAgain;
  readonly rarityRange: RarityRangeSetting & ReadsAgain;
  readonly hiddenEntries: HiddenEntries & ReadsAgain;
  /**
   * Holds the following of eligibility until the call it returns releases it:
   * a change of the Mix, the Rarity Range or the Hidden Entries is written
   * and stands at once, and the Entries read it live, but the Cycle, the
   * plan, the Feed and the Game follow it only once every hold is released,
   * once for all the changes made meanwhile. For a screen the reader changes
   * the Mix on tap by tap while none of those is on screen («Теми»): each
   * following reads every eligible Entry again. A release resolves once they
   * followed; a second call of the same release does nothing.
   */
  readonly hold: () => () => Promise<void>;
}

/**
 * The Rarity Range as the Vocabulary Size Test sets it: the new range
 * stands and is kept once `set` resolves, so the result shows at once. The
 * Cycle, the plan, the Feed and the Game, which read the whole pack to follow
 * it, do so after `pause`, which lets the result draw first; without it, as in
 * tools and tests, right after.
 */
export function setBeforeFollowed({
  rarityRange,
  hold,
  pause = () => Promise.resolve(),
}: Pick<Eligibility, 'rarityRange' | 'hold'> & {
  pause?: (() => Promise<void>) | undefined;
}): Pick<RarityRangeSetting, 'set' | 'state'> {
  return {
    get state() {
      return rarityRange.state;
    },
    async set(range) {
      const release = hold();
      try {
        await rarityRange.set(range);
      } finally {
        void pause().then(release);
      }
    },
  };
}

/**
 * Opens the Entries over the reader's choices, read live: the Mix, then the
 * Rarity Range, then the Hidden Entries, each over the user state and
 * telling `eligibility` after each change. The Entries are made first, as
 * the Mix opens over their Categories and Subcategories with a live Entry, so
 * an empty one is never the only one in; nothing reads an eligible Entry until
 * all three are open. The one wiring the Core composition and its tests share.
 *
 * Each of the three makes its change and writes it before it publishes, so
 * the change stands when following it fails: the publish resolves, the
 * failure goes to `reportError`, and a caller returns its result, a Hide
 * Result with its undo or the Rarity Test's result, as for any change.
 */
export async function openEligibility({
  content,
  edition,
  comparison,
  userState,
  clock,
  eligibility,
  reportError,
}: {
  content: ContentReadPort;
  edition: Parameters<typeof createEntries>[0]['edition'] & MixEdition & RarityRangeEdition;
  comparison: Parameters<typeof createEntries>[0]['comparison'];
  userState: UserState;
  clock: Clock;
  eligibility: Subject<void>;
  reportError: (error: unknown) => void;
}): Promise<Eligibility> {
  const follow = () => eligibility.publish().catch(reportError);
  /** How many holds are on, and whether a change came while one was. */
  let holds = 0;
  let changedWhileHeld = false;
  const followed = {
    publish: async () => {
      if (holds > 0) {
        changedWhileHeld = true;
        return;
      }
      await follow();
    },
  };
  function hold(): () => Promise<void> {
    holds += 1;
    let released = false;
    return async () => {
      if (released) return;
      released = true;
      holds -= 1;
      if (holds > 0 || !changedWhileHeld) return;
      changedWhileHeld = false;
      await follow();
    };
  }
  const entries = createEntries({
    content,
    edition,
    comparison,
    choices: {
      mix: () => mix.state,
      rarityRange: () => rarityRange.state,
      isHidden: (entryId) => hiddenEntries.has(entryId),
    },
  });
  const rows = createEntryRows(entries);
  const [word, correction, withWords] = await Promise.all([
    entries.categoriesWithEntries('word'),
    entries.categoriesWithEntries('correction'),
    content.listSubcategoriesWithWords(),
  ]);
  const subcategories = Object.fromEntries(
    Object.entries(edition.subcategories).map(([categoryId, all]) => [
      categoryId,
      all.filter(({ id }) =>
        withWords.some((one) => one.categoryId === categoryId && one.subcategoryId === id),
      ),
    ]),
  );
  const mix = await openMix({
    edition: { ...edition, subcategories },
    categories: { word, correction },
    userState,
    eligibility: followed,
  });
  const rarityRange = await openRarityRange({ edition, userState, eligibility: followed });
  const hiddenEntries = await openHiddenEntries({ rows, userState, clock, eligibility: followed });
  return { entries, rows, mix, rarityRange, hiddenEntries, hold };
}
