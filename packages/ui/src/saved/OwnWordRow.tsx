import type { OwnWord } from '@slovo/core';

import type { ReactNode } from 'react';

import { ListRow, type EntryRowAction } from '../entries/EntryRow';
import { useReviewDayText } from './review-day-text';

/** A meaning may be 300 characters long: a list shows its start, the word's screen all of it. */
const MEANING_LINES = 2;

/**
 * An Own Word in a list: the text as the reader wrote it over its meaning. In
 * «Мої слова» and «Вчу» it carries the day of its next Review on a chip; one
 * that is Learned has none. A Collection puts its chevron (`accessory`) and its
 * remove action on it. A tap opens the word's screen. Needs a
 * `GestureHandlerRootView` above it.
 */
export function OwnWordRow({
  word,
  dayShown = false,
  accessory,
  actions,
  onPress,
  testID = `own-word-row-${word.ownWordId}`,
}: {
  word: OwnWord;
  dayShown?: boolean;
  accessory?: ReactNode;
  actions?: readonly EntryRowAction[];
  onPress: () => void;
  testID?: string;
}) {
  const reviewDayText = useReviewDayText();
  const days = dayShown ? word.daysUntilReview : undefined;
  return (
    <ListRow
      testID={testID}
      title={word.text}
      subtitle={word.meaning}
      subtitleLines={MEANING_LINES}
      day={days === undefined ? undefined : { label: reviewDayText(days), today: days <= 0 }}
      accessory={accessory}
      actions={actions}
      onPress={onPress}
    />
  );
}
