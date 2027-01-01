import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from '../tokens';
import { useCardFoot } from './card-foot';
import { FeedPageGround } from './FeedPageGround';

/**
 * The Feed's header over the cards: the design's row of the logo, today and
 * the Streak pill (32), a gap (8), and the row of Search (40).
 */
const TOP_ROW = 80;

/**
 * The Feed's header with nothing under the logo row (board p1):
 * the room above the row (8), the row (32) and the room under it (14), where
 * the first card starts.
 */
export const FEED_LOGO_ROW = 54;

/**
 * The Feed header's rows: the status bar's height, and whether the row of
 * Search sits under the logo row while Search is shown (board p1).
 */
export interface FeedHeaderRows {
  readonly top: number;
  readonly toolsRow: boolean;
}

/** The room a Feed page leaves under the status bar, by how its card starts. */
interface FeedClearance {
  /** Under the header's last row. */
  readonly row: number;
  /** Where a card the page's height starts: where the header ends under the logo row alone. */
  readonly card: number;
  /** A row's 8 points lower: the red card of the Word of the Day that scrolls hangs from it (board p1). */
  readonly hanging: number;
}

/** The one place the room under the Feed header is worked out. */
export function feedClearance({ toolsRow }: FeedHeaderRows): FeedClearance {
  const row = toolsRow ? TOP_ROW : FEED_LOGO_ROW;
  return { row, card: toolsRow ? row + space[2] : row, hanging: row + space[2] };
}

/** How a Feed page lays out a card that does not lay out its own page. */
export interface FeedPageLayout {
  readonly style: keyof typeof layouts;
  readonly under: keyof FeedClearance;
}

/**
 * The room above an Entry card that lays out its own page: above a tabbed
 * card in its fixed frame, and above the red card of the Word of the Day that
 * scrolls. None off the Feed, as on a list's Feed.
 */
export interface CardRoom {
  readonly framed: number;
  readonly scrolled: number;
}

const NO_ROOM: CardRoom = { framed: 0, scrolled: 0 };

const CardRoomContext = createContext<CardRoom>(NO_ROOM);

/** The room the page leaves above an Entry card that lays out its own page. */
export function useCardRoom(): CardRoom {
  return useContext(CardRoomContext);
}

/**
 * A page of the Feed, `feed-card-<position>`, under the status bar. An Entry
 * card lays out its own page under the room this page leaves it (a fixed
 * frame where the header ends, or the red card of the Word of the Day that
 * scrolls from the top row); any other card is laid out by `layout`.
 */
export function FeedPageFrame({
  position,
  header,
  layout,
  children,
}: {
  position: number;
  header: FeedHeaderRows;
  layout?: FeedPageLayout | undefined;
  children: ReactNode;
}) {
  const clearance = feedClearance(header);
  const { card, hanging } = clearance;
  const cardFoot = useCardFoot();
  const room = useMemo(() => ({ framed: card, scrolled: hanging }), [card, hanging]);
  return (
    <FeedPageGround testID={`feed-card-${String(position)}`} top={header.top}>
      {layout === undefined ? (
        <CardRoomContext value={room}>{children}</CardRoomContext>
      ) : (
        <View
          testID={`feed-card-${String(position)}-frame`}
          style={[
            styles.page,
            layouts[layout.style],
            layout.style === 'hero' && { paddingBottom: cardFoot },
            { paddingTop: clearance[layout.under] },
          ]}
        >
          {children}
        </View>
      )}
    </FeedPageGround>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
});

const layouts = StyleSheet.create({
  // A card the page's height, closer to the edges, as the Word card (owner 16.11), the
  // Weekly Recap's page too, which ends where the Word card ends (owner 30.11): the room under both is `useCardFoot`.
  hero: { flexGrow: 1, paddingHorizontal: space[3] },
  // The end-of-Cycle card and a Feed Notice but Yesterday sit in the middle of the page.
  centred: { paddingHorizontal: space[6], paddingBottom: space[6] },
  // A Feed Notice that fills its page to 12 points from its sides and foot: the goal-reached
  // card (board XFeed f4), and Yesterday with the Weekly Recap over it (owner 28.12).
  whole: { paddingHorizontal: space[3], paddingBottom: space[3] },
});
