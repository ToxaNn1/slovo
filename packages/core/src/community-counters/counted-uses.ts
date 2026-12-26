import type { Composition } from '../composition-interface';
import type { Knowledge } from '../knowledge/knowledge';
import type { CommunityCounters } from './counter-deltas';

/** Counts a use for the Community Counters; a failure is lost, never thrown. */
const counting =
  (counters: Pick<CommunityCounters, 'countUse'>) =>
  (...use: Parameters<CommunityCounters['countUse']>) =>
    counters.countUse(...use).catch(() => undefined);

/**
 * The Knowledge Marks as a Game writes them, each answer counted for the
 * Community Counters: a confirmation is a right answer, an Unknown mark a
 * wrong one, as a Game's Round writes them (`markAnswer`).
 */
export function countingGameAnswers(
  knowledge: Pick<Knowledge, 'weak' | 'answer' | 'confirm'>,
  counters: Pick<CommunityCounters, 'countUse'>,
): Pick<Knowledge, 'weak' | 'answer' | 'confirm'> {
  const count = counting(counters);
  return {
    weak: () => knowledge.weak(),
    async confirm(entryId) {
      await knowledge.confirm(entryId);
      await count(entryId, 'gameRight');
    },
    async answer(entryId, mark) {
      await knowledge.answer(entryId, mark);
      if (mark === 'unknown') await count(entryId, 'gameWrong');
    },
  };
}

/**
 * The shell's Analytics events with the uses they tell of counted for the
 * Community Counters: a pronunciation play listens to its Entry, an Entry
 * Share Card sent shares it.
 */
export function countingShellUses(
  analytics: Composition['analytics'],
  counters: Pick<CommunityCounters, 'countUse'>,
): Composition['analytics'] {
  const count = counting(counters);
  return {
    ...analytics,
    async pronunciationPlayed(entryId) {
      await Promise.all([analytics.pronunciationPlayed(entryId), count(entryId, 'listened')]);
    },
    async shareCardShared(card, entryId, format) {
      await Promise.all([
        analytics.shareCardShared(card, entryId, format),
        card === 'entry' && entryId !== undefined ? count(entryId, 'shared') : undefined,
      ]);
    },
  };
}
