import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCalmLook } from '../entries/calm-look';
import { feedClearance, type FeedHeaderRows } from '../primitives/FeedPageFrame';
import { FeedPhotoCopy, useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { SearchButton } from '../search/SearchButton';
import { compactCardPadding, entryCardFrame, space } from '../tokens';
import { FeedHeader } from './FeedHeader';
import { HeaderFade } from './HeaderFade';

/**
 * The header that stays put over the cards, on the screen's background from
 * the top edge, so a scrolled card passes under it unseen. Its lower edge
 * fades out inside the top row, so the card fades under it and the first card
 * at rest stays clear of the fade. Over a Feed Background the photo and its
 * scrims are drawn again under the header, in line with those behind the cards,
 * with no fade. The Feed has no XP bar over its cards
 * (board p1): under the logo row only Search, while it is shown.
 */
export function FeedHeaderBar({
  header,
  onSearch,
  ...feedHeader
}: ComponentProps<typeof FeedHeader> & {
  header: FeedHeaderRows;
  onSearch: () => void;
}) {
  const { colors } = useTokens();
  const onPhoto = useOnFeedPhoto();
  const calm = useCalmLook();
  // A bare card's text, which the logo and the Streak stand in line with.
  const textEdge =
    space[3] +
    entryCardFrame.outline +
    entryCardFrame.padding.side * (useCompactLayout() ? compactCardPadding : 1);
  return (
    <View
      testID="feed-header"
      pointerEvents="box-none"
      style={[
        styles.header,
        { paddingTop: header.top, height: header.top + feedClearance(header).row },
        calm && { paddingHorizontal: textEdge },
      ]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {onPhoto ? (
          <FeedPhotoCopy testID="feed-header-photo" text />
        ) : (
          <>
            <View
              testID="feed-header-backdrop"
              style={[styles.headerBackdrop, { backgroundColor: colors.background }]}
            />
            <HeaderFade testID="feed-header-fade" color={colors.background} />
          </>
        )}
      </View>
      <FeedHeader {...feedHeader} />
      {header.toolsRow && (
        <View testID="feed-header-tools" pointerEvents="box-none" style={styles.tools}>
          <View style={styles.headerButtons}>
            <SearchButton onPress={onSearch} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: space[6],
    justifyContent: 'center',
    gap: space[2],
  },
  headerBackdrop: { flex: 1 },
  // Under the header: Search at the end.
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButtons: { marginLeft: 'auto', flexDirection: 'row', gap: space[2] },
});
