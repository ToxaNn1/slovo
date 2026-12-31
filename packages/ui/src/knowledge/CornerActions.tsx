import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCalmLook } from '../entries/calm-look';
import { ActionRowLookProvider, ActionTile } from '../primitives/ActionTile';
import { Icon } from '../primitives/Icon';
import { useEdition } from '../providers/EditionProvider';
import { actionTile, cornerTile } from '../tokens';

/**
 * The actions in an Entry card's top-right corner while marks are swiped
 * (XSwipe bar 6): the «Не подобається» thumbs-down, the heart, the
 * «До колекції» bookmark, each when given, and
 * the «⋯» button that opens the card's menu sheet, each a dark tile with a
 * cream icon, the heart red on it while the Entry is in Favorites; over a Feed
 * Background bare icons, the last one's edge in line with the card's text.
 */
export function CornerActions({
  dislike,
  favorite,
  collection,
  onMore,
  testID = 'corner-actions',
}: {
  dislike?: ReactNode;
  favorite?: ReactNode;
  collection?: ReactNode;
  onMore: () => void;
  testID?: string;
}) {
  const { strings } = useEdition();
  const calm = useCalmLook();
  const label = strings.knowledge.swipe.menu.open;
  return (
    <View style={[styles.row, calm ? styles.icons : styles.tiles]} testID={testID}>
      <ActionRowLookProvider value={calm ? 'icons' : 'corner'}>
        {dislike}
        {favorite}
        {collection}
        <ActionTile
          label={label}
          accessibilityLabel={label}
          onPress={onMore}
          testID={`${testID}-more`}
          icon={({ size, color }) => <Icon name="more" size={size} color={color} />}
        />
      </ActionRowLookProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  tiles: { gap: cornerTile.gap },
  icons: { marginRight: (actionTile.compact.icon - actionTile.compact.width) / 2 },
});
