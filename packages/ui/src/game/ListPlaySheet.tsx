import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TitledSheet } from '../primitives/TitledSheet';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { collectionMenu, roleTextSize, space, typeStyle } from '../tokens';

/** One choice of the sheet: Flashcards or a Game Mode. */
export interface ListPlayChoice {
  readonly key: string;
  readonly title: string;
  /** Its one line under the name. */
  readonly line: string;
}

/**
 * The sheet «Грати» on a Collection, Favorites or History opens: the ink
 * title plate, one bordered group of what can start from the list, Flashcards
 * first, each with its name over its one line, and the cancel button last. A
 * tap on a row asks for it; the cancel button, the scrim, a drag on its top
 * and VoiceOver's escape gesture ask `onCancel`.
 */
export function ListPlaySheet({
  visible,
  choices,
  onChoose,
  onCancel,
  onDismissed,
  testID = 'list-play',
}: {
  visible: boolean;
  choices: readonly ListPlayChoice[];
  onChoose: (key: string) => void;
  onCancel: () => void;
  onDismissed?: (() => void) | undefined;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const texts = strings.game.listPlay;
  return (
    <TitledSheet
      visible={visible}
      title={texts.title}
      cancelLabel={texts.cancel}
      onClose={onCancel}
      onDismissed={onDismissed}
      testID={testID}
    >
      <View style={[styles.group, { borderColor: colors.line }]}>
        {choices.map((choice, index) => (
          <Pressable
            key={choice.key}
            testID={`${testID}-${choice.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${choice.title}. ${choice.line}`}
            {...voice}
            onPress={() => {
              onChoose(choice.key);
            }}
            style={({ pressed }) => [
              styles.row,
              index > 0 && [styles.divided, { borderTopColor: colors.line }],
              pressed && { backgroundColor: colors.surfaceSunken },
            ]}
          >
            <Text
              {...roleTextSize('rowLabel')}
              style={[typeStyle('rowLabel', tokens), { color: colors.ink }]}
            >
              {choice.title}
            </Text>
            <Text
              {...roleTextSize('hint')}
              style={[typeStyle('hint', tokens), { color: colors.muted }]}
            >
              {choice.line}
            </Text>
          </Pressable>
        ))}
      </View>
    </TitledSheet>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: collectionMenu.radius, overflow: 'hidden' },
  row: {
    gap: space[1],
    paddingVertical: collectionMenu.rowPaddingVertical,
    paddingHorizontal: collectionMenu.rowPaddingHorizontal,
  },
  divided: { borderTopWidth: 1 },
});
