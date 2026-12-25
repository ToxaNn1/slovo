import type { LearningEntry } from '@slovo/core';

import { EntryRow } from '../entries/EntryRow';
import { useReviewDayText } from './review-day-text';

/**
 * A row of the «Вчу» list: the Entry with its meaning and its next Review day
 * on a chip on the right, today's in the accent colour. A tap opens the Entry; the list is the Core's own, so the row has
 * no action to rename, delete or take the Entry out.
 */
export function LearningRow({ entry, onPress }: { entry: LearningEntry; onPress: () => void }) {
  const reviewDayText = useReviewDayText();
  return (
    <EntryRow
      testID={`learning-row-${entry.entryId}`}
      row={entry.row}
      day={{
        label: reviewDayText(entry.daysUntilReview),
        today: entry.daysUntilReview <= 0,
      }}
      onPress={onPress}
    />
  );
}
