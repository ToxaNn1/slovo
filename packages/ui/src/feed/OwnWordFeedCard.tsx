import type { OwnWord } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { capitalised } from '../entries/capitalised';
import { TitleRule } from '../entries/EntryCardHead';
import { EntryKicker } from '../entries/EntryKicker';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useLemmaSize } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { entryCardFrame, roleTextSize, space, typeStyle } from '../tokens';

/**
 * An Own Word in the Feed, in the frame of an Entry's card (mock-up 10.2 Б): the kicker that says whose it is, the word, its
 * part of speech and the meaning, cut where the page ends. The card fills its
 * page, and a tap anywhere on it opens the word's screen, where all of the
 * meaning and the marks are.
 */
export function OwnWordFeedCard({ word, onOpen }: { word: OwnWord; onOpen: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const lemmaSize = useLemmaSize();
  const { strings, voice } = useEdition();
  const { one, partsOfSpeech } = strings.ownWords;
  const partOfSpeech = partsOfSpeech[word.partOfSpeech];
  return (
    <Pressable
      testID="feed-own-word"
      accessibilityRole="button"
      accessibilityLabel={[one, word.text, partOfSpeech, word.meaning].join(', ')}
      {...voice}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
          borderColor: colors.ink,
          boxShadow: [
            {
              offsetX: entryCardFrame.shadow,
              offsetY: entryCardFrame.shadow,
              blurRadius: 0,
              color: colors.accent,
            },
          ],
        },
      ]}
    >
      <EntryKicker testID="feed-own-word-kicker" label={one} />
      <View style={styles.title}>
        <WholeWordsText
          {...roleTextSize('heroWord')}
          text={capitalised(word.text, voice.accessibilityLanguage)}
          size={lemmaSize}
          typeRole="heroWord"
          lines={3}
          style={[typeStyle('heroWord', tokens), { color: colors.ink }]}
        />
        <TitleRule testID="feed-own-word-rule" />
      </View>
      <Text
        {...roleTextSize('partOfSpeech')}
        style={[typeStyle('partOfSpeech', tokens), { color: colors.muted }]}
      >
        {partOfSpeech}
      </Text>
      <Text
        testID="feed-own-word-meaning"
        {...roleTextSize('definition')}
        numberOfLines={MEANING_LINES}
        style={[typeStyle('definition', tokens), styles.meaning, { color: colors.ink }]}
      >
        {word.meaning}
      </Text>
    </Pressable>
  );
}

/** The most lines of the meaning, so the longest word and meaning stay inside the card on an iPhone SE. */
const MEANING_LINES = 7;

const styles = StyleSheet.create({
  card: {
    flex: 1,
    alignItems: 'flex-start',
    gap: entryCardFrame.gap,
    borderWidth: entryCardFrame.outline,
    borderRadius: entryCardFrame.radius,
    marginRight: entryCardFrame.shadow,
    marginBottom: entryCardFrame.shadow,
    paddingTop: entryCardFrame.padding.top,
    paddingHorizontal: entryCardFrame.padding.side,
    paddingBottom: entryCardFrame.padding.bottom,
  },
  title: { alignSelf: 'stretch', gap: space[2] },
  meaning: { flexShrink: 1 },
});
