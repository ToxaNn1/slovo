import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useOnFeedPhoto, useTextGround } from '../providers/FeedBackgroundProvider';

/**
 * A page of a Feed, `testID`, `top` clear above its content. Over a Feed
 * Background the scrim its texts need lies under the whole page and moves with
 * it, so a card on its way keeps its texts readable.
 */
export function FeedPageGround({
  testID,
  top = 0,
  children,
}: {
  testID: string;
  top?: number;
  children: ReactNode;
}) {
  const onPhoto = useOnFeedPhoto();
  const scrim = useTextGround();
  return (
    <View testID={testID} style={[styles.page, { paddingTop: top }]}>
      {onPhoto && (
        <View
          testID={`${testID}-scrim`}
          pointerEvents="none"
          style={[styles.scrim, { backgroundColor: scrim }]}
        />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFill },
});
