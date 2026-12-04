import { dateParts } from '@slovo/contracts';
import type { LocalDate } from '@slovo/core';
import { StyleSheet, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { badgePadding, space, roleTextSize, typeStyle } from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { EntryKicker } from './EntryKicker';
import { useOnAccent } from './on-accent';
import { DigitText } from '../primitives/DigitText';

/**
 * The filled accent badge that marks the Word of the Day, such as
 * "Слово дня · 11 жовтня", drawn in capitals over the Lemma. VoiceOver reads
 * the label as written. On the red ground it is the bare kicker in the key
 * ink, with no fill.
 */
export function WordOfTheDayBadge({ day: { month, day } }: { day: LocalDate }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const keyInk = useSchemeColors('light').ink;
  const onAccent = useOnAccent();
  const label = fill(strings.wordOfTheDay.badge, dateParts(strings.dates, { day, month }, 'full'));
  return (
    <View
      testID="word-of-the-day-badge"
      accessible
      accessibilityLabel={label}
      {...voice}
      style={
        onAccent
          ? styles.kicker
          : [styles.badge, { backgroundColor: colors.accent, borderRadius: radii.chip }]
      }
    >
      <DigitText
        {...roleTextSize(onAccent ? 'heroKicker' : 'wordOfTheDayEyebrow')}
        style={
          onAccent
            ? [typeStyle('heroKicker', tokens), { color: keyInk }]
            : [typeStyle('wordOfTheDayEyebrow', tokens), { color: colors.background }]
        }
      >
        {label}
      </DigitText>
    </View>
  );
}

/**
 * The kicker that marks the Word of the Day on its tabbed card (board p1): a red wedge and «СЛОВО ДНЯ · 07.11» in red capitals, no fill.
 * VoiceOver reads the label as written.
 */
export function WordOfTheDayKicker({ day: { month, day } }: { day: LocalDate }) {
  const { strings } = useEdition();
  const label = fill(
    strings.wordOfTheDay.kicker,
    dateParts(strings.dates, { day, month }, 'tight'),
  );
  return <EntryKicker testID="word-of-the-day-kicker" label={label} />;
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: badgePadding.horizontal,
    paddingVertical: badgePadding.vertical,
    marginBottom: space[3],
  },
  kicker: { alignSelf: 'flex-start' },
});
