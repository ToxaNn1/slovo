'use no memo';
// Reanimated code: the React Compiler skips this module.

import { dateParts } from '@slovo/contracts';
import {
  dateKeyOf,
  withoutStress,
  type PreviousWordsBlock,
  type WordOfTheDayArchiveDay,
} from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useCascade } from '../primitives/useCascade';
import { Wedge } from '../primitives/Wedge';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  dashboard,
  pressedFade,
  previousWordRow,
  STACK_AT_FONT_SCALE,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { BlockTitle } from './BlockTitle';

/**
 * «Минулі Слова дня» on the Dashboard: the archive's newest days
 * before today, each a row of the day over the month's short form, the Lemma
 * over its Definition on one line each, and a chevron, rising in one after
 * another. A tap opens the Entry card, which makes nothing Seen. At a large
 * text size the day stands over the Lemma, on one line at a capped size, and
 * the Lemma and its Definition wrap in whole words instead of being cut.
 */
export function PreviousWords({
  block,
  onOpen,
}: {
  block: PreviousWordsBlock;
  onOpen: (entryId: string) => void;
}) {
  const { strings } = useEdition();
  return (
    <View testID="dashboard-previous-words">
      <View style={styles.title}>
        <BlockTitle title={strings.dashboard.previousWords.title} />
      </View>
      {block.days.map((day, index) => (
        <PreviousWordRow key={dateKeyOf(day.date)} day={day} index={index} onOpen={onOpen} />
      ))}
    </View>
  );
}

/** One day of the archive, rising in after the `index` rows above it. */
function PreviousWordRow({
  day: { date, dateLabel, row },
  index,
  onOpen,
}: {
  day: WordOfTheDayArchiveDay;
  index: number;
  onOpen: (entryId: string) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  // The board starts each Lemma with a capital, in the Edition's language.
  const [first = '', ...rest] = Array.from(row.title);
  const lemma = first.toLocaleUpperCase(voice.accessibilityLanguage) + rest.join('');
  const rise = useCascade(index, { variant: 'rise', ...previousWordRow.cascade });
  const stacked = useTextScale() >= STACK_AT_FONT_SCALE;
  const day = (
    <Text
      {...roleTextSize('previousDate')}
      {...voice}
      numberOfLines={1}
      style={[styles.date, typeStyle('previousDate', tokens), { color: colors.muted }]}
    >
      {fill(strings.dates.tight, dateParts(strings.dates, date, 'tight'))}
    </Text>
  );
  return (
    <Animated.View style={rise}>
      <Pressable
        testID={`dashboard-previous-word-${dateKeyOf(date)}`}
        accessibilityRole="button"
        accessibilityLabel={`${dateLabel}. ${withoutStress(lemma)}. ${row.secondLine}`}
        accessibilityLanguage={voice.accessibilityLanguage}
        onPress={() => {
          onOpen(row.entryId);
        }}
        style={({ pressed }) => [
          styles.row,
          { borderBottomColor: colors.line },
          pressed && styles.pressed,
        ]}
      >
        {!stacked && day}
        <View style={styles.text}>
          {stacked && day}
          <Text
            {...roleTextSize('previousWord')}
            {...voice}
            numberOfLines={stacked ? undefined : 1}
            style={[typeStyle('previousWord', tokens), { color: colors.ink }]}
          >
            {lemma}
          </Text>
          <Text
            {...roleTextSize('previousDefinition')}
            {...voice}
            numberOfLines={stacked ? undefined : 1}
            style={[typeStyle('previousDefinition', tokens), { color: colors.muted }]}
          >
            {row.secondLine}
          </Text>
        </View>
        <Wedge
          points={previousWordRow.chevron.points}
          color={colors.ink}
          width={previousWordRow.chevron.width}
          height={previousWordRow.chevron.height}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: dashboard.previousTitleGap },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: previousWordRow.gap,
    paddingVertical: previousWordRow.padding,
    borderBottomWidth: previousWordRow.border,
  },
  pressed: { opacity: pressedFade },
  date: { minWidth: previousWordRow.dateWidth },
  text: { flex: 1, minWidth: 0, gap: previousWordRow.textGap },
});
