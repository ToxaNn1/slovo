import type { OwnWord } from '@slovo/core';

import { ListRow } from '../entries/EntryRow';
import { useReviewDayText } from './review-day-text';

/**
 * An Own Word in a list: the text as the reader wrote it over its meaning. In
 * «Мої слова» and «Вчу» it carries the day of its next Review on a chip; one
 * that is Learned has none. A tap opens the word's screen. Needs a
 * `GestureHandlerRootView` above it.
 */
export function OwnWordRow({
  word,
  dayShown = false,
  onPress,
}: {
  word: OwnWord;
  dayShown?: boolean;
  onPress: () => void;
}) {
  const reviewDayText = useReviewDayText();
  const days = dayShown ? word.daysUntilReview : undefined;
  return (
    <ListRow
      testID={`own-word-row-${word.ownWordId}`}
      title={word.text}
      subtitle={word.meaning}
      day={days === undefined ? undefined : { label: reviewDayText(days), today: days <= 0 }}
      onPress={onPress}
    />
  );
}
