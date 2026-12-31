import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCardFoot } from '../primitives/card-foot';
import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useCardRoom } from '../primitives/FeedPageFrame';
import { PagerScrollView } from '../primitives/VerticalPager';
import { space } from '../tokens';

/**
 * The page an Entry card lays itself out on: the testID its frame or scroll
 * takes after. The room above it is the Feed page's (`FeedPageFrame`).
 */
export interface EntryCardPage {
  /** Names the frame `<testID>-frame` and the scroll `<testID>-scroll`. */
  testID: string;
  /** The safe area the page runs into at its foot; none over the tab bar. */
  under?: number;
}

/**
 * A tabbed card is a fixed frame the page's height: nothing around it scrolls,
 * only an opened tab inside it, so its frame and tab bar never move. Over a
 * Feed Background it reaches the page's foot (owner, 31.12).
 * Any other card, the red one of the Word of the Day Self-check keeps closed,
 * scrolls, under the room its Feed page leaves above it.
 */
export function CardPage({
  page,
  framed,
  children,
}: {
  page: EntryCardPage;
  framed: boolean;
  children: ReactNode;
}) {
  const room = useCardRoom();
  const onPhoto = useOnFeedPhoto();
  const cardFoot = useCardFoot(page.under);
  return framed ? (
    <View
      testID={`${page.testID}-frame`}
      style={[
        styles.page,
        styles.content,
        // Over a photo the card's tabs lie at the page's foot, which `FeedPageGround` clears.
        { paddingBottom: onPhoto ? 0 : cardFoot },
        { paddingTop: room.framed },
      ]}
    >
      {children}
    </View>
  ) : (
    <PagerScrollView
      testID={`${page.testID}-scroll`}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: cardFoot },
        { paddingTop: room.scrolled },
      ]}
    >
      {children}
    </PagerScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  // The card closer to the edges; the room under it is `useCardFoot`.
  content: { flexGrow: 1, paddingHorizontal: space[3] },
});
