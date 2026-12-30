import type { ColorTokens } from '@slovo/contracts';
import type { OwnWord } from '@slovo/core';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { capitalised } from '../entries/capitalised';
import { TitleRule } from '../entries/EntryCardHead';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useLemmaSize } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { entryCardFrame, roleTextSize, space, typeStyle } from '../tokens';

/**
 * The frame of an Own Word's card, in the Feed and on its screen alike: an
 * Entry card's, outlined in ink over the red offset shadow. It fills its page.
 */
export function ownWordFrame(colors: ColorTokens, pressed = false): ViewStyle[] {
  return [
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
  ];
}

/** The word of an Own Word's card over the slanted red rule, and its part of speech; the card's gap parts the two. */
export function OwnWordTitle({ word, testID }: { word: OwnWord; testID: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const lemmaSize = useLemmaSize();
  const { strings, voice } = useEdition();
  return (
    <>
      <View style={styles.title}>
        <WholeWordsText
          {...roleTextSize('heroWord')}
          {...voice}
          accessibilityRole="header"
          text={capitalised(word.text, voice.accessibilityLanguage)}
          size={lemmaSize}
          typeRole="heroWord"
          lines={3}
          style={[typeStyle('heroWord', tokens), { color: colors.ink }]}
        />
        <TitleRule testID={`${testID}-rule`} />
      </View>
      <Text
        {...roleTextSize('partOfSpeech')}
        {...voice}
        style={[typeStyle('partOfSpeech', tokens), { color: colors.muted }]}
      >
        {strings.ownWords.partsOfSpeech[word.partOfSpeech]}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    gap: entryCardFrame.gap,
    borderWidth: entryCardFrame.outline,
    borderRadius: entryCardFrame.radius,
    marginRight: entryCardFrame.shadow,
    marginBottom: entryCardFrame.shadow,
    paddingTop: entryCardFrame.padding.top,
    paddingHorizontal: entryCardFrame.padding.side,
    paddingBottom: entryCardFrame.padding.bottom,
  },
  title: { gap: space[2] },
});
