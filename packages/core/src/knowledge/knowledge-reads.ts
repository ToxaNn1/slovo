import type { Edition } from '../edition/edition';
import type { HiddenEntries } from '../mix/hidden-entries';
import type { KeptKnowledgeMarks } from './kept-knowledge-marks';
import { knowledgeOff, noneConfirmed, type KnowledgeState } from './knowledge-state';

/** The reads of the Knowledge Marks, as `Knowledge` names them. */
export interface KnowledgeReads {
  readonly state: KnowledgeState;
  readonly weak: () => readonly string[];
  readonly knownAmong: (entryIds: readonly string[]) => number;
  readonly isKnown: (entryId: string) => boolean;
  readonly confirmedAfter: (at: string) => number;
}

/**
 * The reads of the kept marks and of their `state`, under the Feature
 * Switches: with `knowledge` off nothing is marked, and with
 * `confirmedEntries` off nothing is confirmed. The switches are read at each
 * call, as the remote switches can turn them off while the app runs.
 */
export function knowledgeReads({
  edition,
  kept,
  hiddenEntries,
  state,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  kept: Pick<KeptKnowledgeMarks, 'records' | 'confirmed' | 'rowOf'>;
  hiddenEntries: Pick<HiddenEntries, 'has'>;
  /** The state of the marks, the switches aside. */
  state: () => KnowledgeState;
}): KnowledgeReads {
  /** The state with the confirmed counts hidden, of the state it was made from. */
  let hiding: { of: KnowledgeState; state: KnowledgeState } | undefined;
  return {
    get state() {
      if (!edition.isFeatureEnabled('knowledge')) return knowledgeOff;
      const shown = state();
      if (edition.isFeatureEnabled('confirmedEntries')) return shown;
      // The same object until the state changes, as with the counts shown.
      if (hiding?.of !== shown)
        hiding = { of: shown, state: { ...shown, confirmed: noneConfirmed } };
      return hiding.state;
    },
    weak: () => {
      if (!edition.isFeatureEnabled('knowledge')) return [];
      const unknown = [...kept.records].flatMap(([entryId, record]) =>
        record.mark === 'unknown' && !hiddenEntries.has(entryId) ? [entryId] : [],
      );
      return [...new Set([...unknown, ...state().due])];
    },
    knownAmong: (entryIds) => {
      if (!edition.isFeatureEnabled('knowledge')) return 0;
      return [...new Set(entryIds)].filter((entryId) => kept.records.get(entryId)?.mark === 'known')
        .length;
    },
    isKnown: (entryId) => {
      return edition.isFeatureEnabled('knowledge') && kept.records.get(entryId)?.mark === 'known';
    },
    confirmedAfter: (at) => {
      if (!edition.isFeatureEnabled('confirmedEntries')) return 0;
      let total = 0;
      for (const [entryId, when] of kept.confirmed)
        if (when > at && kept.rowOf.has(entryId)) total += 1;
      return total;
    },
  };
}
