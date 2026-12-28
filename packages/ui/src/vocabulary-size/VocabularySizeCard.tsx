import { sentences } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { gameHub, pressedFade, roleTextSize, typeStyle, vocabularySizeLayout } from '../tokens';
import { DigitText } from '../primitives/DigitText';
import { WholeWordsText } from '../primitives/WholeWordsText';

const { card } = vocabularySizeLayout;

/**
 * The Vocabulary Size Test's red card at the top of the Games hub: before a
 * first result, its slanted name, its line («Дві хвилини, і дізнаєшся.») and
 * its ink button («Перевірити»); once a result is kept, a smaller card with
 * the last number and «Перевірити ще раз», so the Daily Crossword's card
 * under it stays the hub's loud one. A tap anywhere on it opens the test,
 * and VoiceOver reads it as one button.
 */
export function VocabularySizeCard({
  title,
  line,
  action,
  last,
  onPress,
  testID,
}: {
  /** «Скільки слів ти знаєш?» */
  title: string;
  /** «Дві хвилини, і дізнаєшся.» */
  line: string;
  /** «Перевірити», or «Перевірити ще раз» once a result is kept. */
  action: string;
  /** The last result, such as «Минулого разу — близько 7 000 слів»; none before a first. */
  last: string | undefined;
  onPress: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const compact = last !== undefined;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={sentences(compact ? [title, last, action] : [title, line, action])}
      {...voice}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          padding: compact ? card.compactPadding : card.padding,
          backgroundColor: colors.panel,
          shadowColor: colors.fillEdge,
          opacity: pressed ? pressedFade : 1,
        },
      ]}
    >
      <View style={styles.lines}>
        {compact ? (
          <Text
            {...roleTextSize('hubCardLine')}
            style={[typeStyle('hubCardLine', tokens), { color: colors.onPanel }]}
          >
            {title}
          </Text>
        ) : (
          <WholeWordsText
            {...roleTextSize('vocabularySizeCardTitle')}
            text={title}
            typeRole="vocabularySizeCardTitle"
            style={[
              typeStyle('vocabularySizeCardTitle', tokens),
              styles.slanted,
              { color: colors.onPanel },
            ]}
          />
        )}
        <Text
          {...roleTextSize(compact ? 'vocabularySizeCardLast' : 'hubCardLine')}
          style={[
            typeStyle(compact ? 'vocabularySizeCardLast' : 'hubCardLine', tokens),
            { color: colors.onPanel },
          ]}
        >
          {compact ? last : line}
        </Text>
      </View>
      <View
        style={[
          styles.button,
          {
            minHeight: compact ? card.button.compactHeight : card.button.height,
            backgroundColor: colors.panelButton,
            shadowColor: colors.fillEdge,
            borderRadius: tokens.radii.button,
          },
        ]}
      >
        <DigitText
          {...roleTextSize('hubButton')}
          style={[typeStyle('hubButton', tokens), { color: colors.onPanelButton }]}
        >
          {action}
        </DigitText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: card.gap,
    borderRadius: card.radius,
    shadowOffset: { width: 0, height: card.depth },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  lines: { gap: card.lineGap },
  slanted: { transform: [{ skewX: gameHub.titleSkew }] },
  button: {
    alignSelf: 'flex-start',
    paddingHorizontal: card.button.paddingHorizontal,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: card.button.depth },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
});
