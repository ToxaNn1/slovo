import type { OwnWord } from '@slovo/core';
import { Pressable, StyleSheet, Text } from 'react-native';

import { EntryKicker } from '../entries/EntryKicker';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { ownWordDrawing, roleTextSize, space, typeStyle } from '../tokens';

/**
 * An Own Word in the Feed: the kicker that says whose it is, the word, its
 * part of speech and the meaning, cut where the page ends. The card fills its
 * page, and a tap anywhere on it opens the word's screen, where all of the
 * meaning and the marks are.
 */
export function OwnWordFeedCard({ word, onOpen }: { word: OwnWord; onOpen: () => void }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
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
          borderColor: colors.line,
          borderRadius: radii.card,
        },
      ]}
    >
      <EntryKicker testID="feed-own-word-kicker" label={one} />
      <WholeWordsText
        {...roleTextSize('collectionTitle')}
        text={word.text}
        typeRole="collectionTitle"
        style={[typeStyle('collectionTitle', tokens), styles.word, { color: colors.ink }]}
      />
      <Text
        {...roleTextSize('partOfSpeech')}
        style={[typeStyle('partOfSpeech', tokens), styles.partOfSpeech, { color: colors.muted }]}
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
    borderWidth: 1,
    padding: space[5],
    overflow: 'hidden',
  },
  word: { marginTop: ownWordDrawing.titleTop },
  partOfSpeech: { marginTop: space[3] },
  meaning: { marginTop: ownWordDrawing.meaningTop, flexShrink: 1 },
});
