import { StyleSheet, View } from 'react-native';

import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { categoryCover, roleTextSize, typeStyle } from '../tokens';
import { CategoryPicture } from './CategoryPicture';

/** The lines a tile's name takes, the room every tile keeps for it. */
const NAME_LINES = 2;

const { name: nameBox, rule } = categoryCover;

/**
 * A Category's tile on the Dashboard's rail and in k1 (owner 28.12): its
 * picture on the sunken ground over its name, as its cover on «Мої Теми», with
 * no check box. Every tile of a row is `height` tall: at a large text size the
 * name takes its room from the picture. A tap opens the Category; VoiceOver
 * reads its name.
 */
export function CategoryCover({
  categoryId,
  name,
  accessibilityLabel = name,
  height,
  radius,
  onPress,
  testID,
}: {
  categoryId: string;
  name: string;
  /** What VoiceOver reads for the tile; its name unless given. */
  accessibilityLabel?: string | undefined;
  height: number;
  radius: number;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const type = typeStyle('mixCoverNameSmall', tokens);
  return (
    <PressedTile
      testID={testID}
      radius={radius}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      faceStyle={[styles.face, { height }]}
    >
      <View style={[styles.picture, { backgroundColor: colors.surfaceSunken }]}>
        <CategoryPicture categoryId={categoryId} idPrefix={testID} />
      </View>
      <View
        style={[
          styles.name,
          {
            borderTopColor: colors.ink,
            minHeight: rule + nameBox.top + NAME_LINES * type.lineHeight + nameBox.bottom,
          },
        ]}
      >
        <WholeWordsText
          {...voice}
          {...roleTextSize('mixCoverNameSmall')}
          testID={`${testID}-name`}
          text={name}
          typeRole="mixCoverNameSmall"
          lines={NAME_LINES}
          hyphenBreaks
          style={[type, { color: colors.ink }]}
        />
      </View>
    </PressedTile>
  );
}

const styles = StyleSheet.create({
  face: { overflow: 'hidden' },
  picture: { flex: 1, overflow: 'hidden' },
  name: {
    borderTopWidth: rule,
    paddingHorizontal: nameBox.x,
    paddingTop: nameBox.top,
    paddingBottom: nameBox.bottom,
  },
});
