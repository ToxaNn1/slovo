import type { KnowledgeMark, OwnWord } from '@slovo/core';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '../primitives/Button';
import { LabelChip } from '../primitives/LabelChip';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { ownWordDrawing, roleTextSize, space, typeStyle } from '../tokens';
import { useReviewDayText } from './review-day-text';

const MARKS: readonly KnowledgeMark[] = ['unknown', 'known'];

/**
 * An Own Word on its screen: the text, its part of speech, the day of its next
 * Review and the meaning, then «Не знаю» and «Знаю», the mark it has now
 * filled, and what else the reader can do with it. It shows nothing an Own
 * Word has not: no rarity, Stress, forms, picture or sound.
 */
export function OwnWordCard({
  word,
  onMark,
  actions,
}: {
  word: OwnWord;
  onMark: (mark: KnowledgeMark) => void;
  /** «До колекції», «Змінити», «Видалити». */
  actions: readonly {
    readonly label: string;
    readonly onPress: () => void;
    readonly testID: string;
  }[];
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const reviewDayText = useReviewDayText();
  const days = word.daysUntilReview;
  const review =
    days === undefined ? undefined : `${strings.knowledge.review}: ${reviewDayText(days)}`;
  return (
    <View style={styles.card}>
      <WholeWordsText
        {...roleTextSize('collectionTitle')}
        accessibilityRole="header"
        {...voice}
        text={word.text}
        typeRole="collectionTitle"
        style={[typeStyle('collectionTitle', tokens), { color: colors.ink }]}
      />
      <View style={styles.labels}>
        <Text
          {...roleTextSize('partOfSpeech')}
          {...voice}
          style={[typeStyle('partOfSpeech', tokens), { color: colors.muted }]}
        >
          {strings.ownWords.partsOfSpeech[word.partOfSpeech]}
        </Text>
        {review !== undefined && (
          <LabelChip
            testID="own-word-review"
            text={review}
            accessibilityLabel={review}
            size="roomy"
          />
        )}
      </View>
      <Text
        testID="own-word-definition"
        {...roleTextSize('definition')}
        {...voice}
        style={[typeStyle('definition', tokens), styles.meaning, { color: colors.ink }]}
      >
        {word.meaning}
      </Text>
      <View style={styles.marks}>
        {MARKS.map((mark) => (
          <View key={mark} style={styles.mark}>
            <Button
              testID={`own-word-${mark}`}
              variant={word.shown === mark ? 'inverse' : 'neutral'}
              selected={word.shown === mark}
              label={strings.knowledge[mark]}
              oneLine
              onPress={() => {
                onMark(mark);
              }}
            />
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        {actions.map(({ label, onPress, testID }) => (
          <Button key={testID} testID={testID} variant="ghost" label={label} onPress={onPress} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: ownWordDrawing.titleTop, paddingHorizontal: space[5] },
  labels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[3],
  },
  meaning: { marginTop: ownWordDrawing.meaningTop },
  marks: { flexDirection: 'row', gap: ownWordDrawing.buttonGap, marginTop: space[8] },
  mark: { flex: 1 },
  actions: { marginTop: space[5], gap: space[1] },
});
