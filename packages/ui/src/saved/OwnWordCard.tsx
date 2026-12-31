import type { KnowledgeMark, OwnWord } from '@slovo/core';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { EntryKicker } from '../entries/EntryKicker';
import { KickerRow } from '../entries/KickerRow';
import { MarkSwitch } from '../knowledge/MarkSwitch';
import { ScrollMoreHint, useScrollMore } from '../primitives/ScrollMoreHint';
import { useEdition } from '../providers/EditionProvider';
import { useLemmaSize } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  capitalMarkRoom,
  entryCardFrame,
  ownWordDrawing,
  roleTextSize,
  space,
  typeStyle,
} from '../tokens';
import { OwnWordTitle, useOwnWordFrame } from './OwnWordFrame';
import { useReviewDayText } from './review-day-text';

/**
 * An Own Word on its screen (variant А, owner 28.12): the card it has in the
 * Feed, the `corner` tiles beside its kicker, the day of its next Review at its
 * foot, and under it the «Не знаю» / «Знаю» switch, neither half raised while a
 * Review is due. The card fills the page; a word and a meaning too long for it
 * scroll inside it, between the kicker and the foot. It shows nothing an Own
 * Word has not: no rarity, Stress, forms, picture or sound.
 */
export function OwnWordCard({
  word,
  corner,
  onMark,
}: {
  word: OwnWord;
  /** The «До колекції» and «⋯» tiles (`CornerActions`). */
  corner: ReactNode;
  onMark: (mark: KnowledgeMark) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const frame = useOwnWordFrame();
  const { strings, voice } = useEdition();
  const reviewDayText = useReviewDayText();
  const scrollMore = useScrollMore();
  // The scroll starts higher by the room of the word's capital marks, so its edge cuts none.
  const markRoom = capitalMarkRoom('heroWord', tokens, useLemmaSize());
  const days = word.daysUntilReview;
  const day = days === undefined ? undefined : reviewDayText(days);
  return (
    <View style={styles.page}>
      <View testID="own-word-card" style={frame()}>
        <KickerRow testID="own-word-kicker-row" corner={corner}>
          <EntryKicker testID="own-word-kicker" label={strings.ownWords.one} />
        </KickerRow>
        <View style={[styles.body, { marginTop: 0 - markRoom }]}>
          <ScrollView
            testID="own-word-scroll"
            showsVerticalScrollIndicator={false}
            alwaysBounceVertical={false}
            onLayout={scrollMore.onLayout}
            onContentSizeChange={scrollMore.onContentSizeChange}
            onScroll={scrollMore.onScroll}
            scrollEventThrottle={16}
            contentContainerStyle={[styles.content, { paddingTop: markRoom }]}
          >
            <OwnWordTitle word={word} testID="own-word" />
            <Text
              testID="own-word-definition"
              {...roleTextSize('definition')}
              {...voice}
              style={[typeStyle('definition', tokens), { color: colors.ink }]}
            >
              {word.meaning}
            </Text>
          </ScrollView>
          <ScrollMoreHint
            more={scrollMore.more}
            color={colors.surface}
            ink={colors.ink}
            testID="own-word-more"
          />
        </View>
        {day !== undefined && (
          <View style={[styles.foot, { borderColor: colors.line }]}>
            <Text
              testID="own-word-review"
              {...roleTextSize('partOfSpeech')}
              {...voice}
              accessibilityLabel={`${strings.knowledge.review}: ${day}`}
              style={[typeStyle('partOfSpeech', tokens), { color: colors.muted }]}
            >
              {`${strings.knowledge.review}: `}
              <Text style={{ color: colors.ink }}>{day}</Text>
            </Text>
          </View>
        )}
      </View>
      <MarkSwitch
        mark={word.shown === 'review' ? undefined : word.shown}
        labels={strings.knowledge}
        answered={false}
        onSet={onMark}
        testID="own-word"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    gap: ownWordDrawing.marksTop,
    paddingTop: ownWordDrawing.cardTop,
    paddingHorizontal: space[4],
    paddingBottom: space[3],
  },
  body: { flex: 1, minHeight: 0 },
  content: { gap: entryCardFrame.gap },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: ownWordDrawing.footTop },
});
