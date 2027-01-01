import { fill } from '@slovo/contracts';
import type { AnyEntryCard, CategoryFeedPage, Composition } from '@slovo/core';
import {
  BackLink,
  EntryCard,
  FeedError,
  FeedGround,
  FeedPageGround,
  Placeholder,
  space,
  UndoToastProvider,
  useFeedGround,
  useTextGround,
  VerticalPager,
} from '@slovo/ui';
import { Redirect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposition, useCompositionRead } from '../composition';
import { editionStrings } from '../edition/edition';
import { ShownCardFeatures } from '../entries/card-features';
import { useEntrySlots } from '../entries/entry-actions';
import { useOpenEntry } from '../entry-ahead';
import { FeedMusic } from '../feed-music/feed-music';
import { useInForeground } from '../foreground/in-foreground';
import { keep } from '../keep';
import { ReadFailed } from '../read-failed';
import { useFeedPhoto } from '../settings/feed-background';
import { LightStatusBar } from '../shell/light-status-bar';
import { useShown } from '../shown-in-effect';

const { feed: feedStrings } = editionStrings;
const turnActionLabels = { next: feedStrings.nextEntry, previous: feedStrings.previousEntry };
/** The pages drawn past the one on screen, so the next swipe always has a card to turn to. */
const AHEAD = 2;

/** What a list's Feed reads once: its name and its pages. Each page reads its own card as it is drawn. */
export interface ListFeedRead {
  /** The list's name, on the back tile and in each kicker. */
  readonly name: string;
  /** The page at a position from the tapped Entry; `undefined` for a list with no Entries. */
  readonly pageAt: (position: number) => CategoryFeedPage | undefined;
}

interface ListFeedProps {
  /** Reads the list; `undefined` for a list there is none of, which returns home. */
  readonly read: (composition: Composition) => Promise<ListFeedRead | undefined>;
  /** What a failed read logs. */
  readonly failure: string;
  /** The kicker of each card; takes `{name}`, `{place}` and `{of}`. */
  readonly kicker: string;
  /** The screen's test id; the pager, its cards and the back tile hang off it. */
  readonly testID: string;
  /**
   * Whether the card on screen counts toward Seen: a Category's Feed tells
   * the Core each card in sight, which makes an Entry never Seen before Seen
   * after the Feed's dwell. Other lists make nothing Seen.
   */
  readonly makesSeen?: boolean;
}

/**
 * A list's Feed: the list's Entries alone, one card a page,
 * from the tapped one on in the list's order and round again after the last,
 * endlessly, each card's kicker naming its place, «Категорія · Емоції · 2 з 4».
 * Its marks are any card's and it keeps the Feed's place. It makes nothing
 * Seen, except that a Category's Feed (`makesSeen`) makes an Entry never Seen
 * before Seen after the Feed's dwell.
 * Its back tile, named for the list, returns to the list's screen.
 */
export function ListFeedScreen(props: ListFeedProps) {
  const photo = useFeedPhoto();
  return (
    <FeedGround photo={photo}>
      {photo !== undefined && <LightStatusBar />}
      <UndoToastProvider>
        <ListFeed {...props} />
      </UndoToastProvider>
    </FeedGround>
  );
}

function ListFeed({ read, failure, kicker, testID, makesSeen = false }: ListFeedProps) {
  const ground = useFeedGround();
  const headerGround = useTextGround();
  const { mixPlace } = useShown();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const reading = useCompositionRead(read, failure);
  const list = reading.status === 'ready' ? reading.value : undefined;
  const [drawn, setDrawn] = useState(1 + AHEAD);
  const [onScreen, setOnScreen] = useState(0);
  const focused = useIsFocused();
  const inForeground = useInForeground();
  const pages = useMemo(
    () =>
      list === undefined
        ? []
        : Array.from({ length: drawn }, (_, position) => list.pageAt(position)).filter(
            (page) => page !== undefined,
          ),
    [list, drawn],
  );
  const renderPage = useCallback(
    (page: CategoryFeedPage, position: number) =>
      list === undefined ? null : (
        <ListFeedPageView
          entryId={page.entryId}
          testID={`${testID}-card-${String(position)}`}
          kicker={fill(kicker, {
            name: list.name,
            place: String(page.place),
            of: String(page.of),
          })}
        />
      ),
    [list, kicker, testID],
  );
  const onIndexChange = useCallback((position: number) => {
    setDrawn((now) => Math.max(now, position + 1 + AHEAD));
    setOnScreen(position);
  }, []);

  useSeenInSight(makesSeen ? pages[onScreen]?.entryId : undefined);

  if (reading.status === 'failed')
    return (
      <ReadFailed
        back={{ testID: `${testID}-back`, label: editionStrings.back }}
        onRetry={reading.retry}
        testID={`${testID}-error`}
      />
    );
  // A list there is none of returns home, as its screen does.
  if (reading.status === 'ready' && reading.value === undefined) return <Redirect href="/" />;
  if (reading.status === 'ready' && pages.length === 0)
    return <Placeholder message={editionStrings.noWords[mixPlace]} />;
  return (
    <View testID={`${testID}-screen`} style={[styles.screen, { backgroundColor: ground }]}>
      <View style={[styles.header, { paddingTop: top + space[2], backgroundColor: headerGround }]}>
        <View style={styles.back}>
          <BackLink
            testID={`${testID}-back`}
            label={list?.name ?? ''}
            onPress={() => {
              router.back();
            }}
          />
        </View>
        <FeedMusic inSight={focused && inForeground} />
      </View>
      {/* Under the back tile's row, so a scrolled card passes under nothing. */}
      <View style={styles.pager}>
        <ShownCardFeatures place="listFeed">
          <VerticalPager
            testID={testID}
            items={pages}
            renderPage={renderPage}
            onIndexChange={onIndexChange}
            turnActionLabels={turnActionLabels}
          />
        </ShownCardFeatures>
      </View>
    </View>
  );
}

/**
 * Tells the Core the Entry whose card is in sight: `entryId` while the screen
 * is focused and the app in the foreground, none otherwise and once the screen
 * closes, so the card that leaves makes its Entry Seen by the Feed's dwell.
 */
function useSeenInSight(entryId: string | undefined) {
  const { feed } = useComposition();
  const focused = useIsFocused();
  const inForeground = useInForeground();
  const inSight = focused && inForeground ? entryId : undefined;
  useEffect(() => {
    void keep('the Seen of a Category Feed', feed.showInCategoryFeed(inSight));
  }, [feed, inSight]);
  useEffect(
    () => () => {
      void keep('the Seen of a Category Feed', feed.showInCategoryFeed(undefined));
    },
    [feed],
  );
}

/**
 * A page of a list's Feed: its Entry's own card, with its place in the
 * kicker, read with `entryCard` once the page is drawn. `entryCard` writes
 * nothing: only the card in sight, told to the Core, makes anything Seen.
 */
function ListFeedPageView({
  entryId,
  testID,
  kicker,
}: {
  entryId: string;
  testID: string;
  kicker: string;
}) {
  const read = useCallback((open: Composition) => open.entryCard(entryId), [entryId]);
  const reading = useCompositionRead(read, 'Could not read a card of a list Feed');
  const { title, message, retry } = editionStrings.loadFailed;
  const { bottom } = useSafeAreaInsets();
  return (
    <FeedPageGround testID={testID} foot={bottom}>
      {reading.status === 'failed' && (
        <FeedError
          title={title}
          message={message}
          retry={retry}
          onRetry={reading.retry}
          testID={`${testID}-error`}
        />
      )}
      {reading.status === 'ready' && reading.value !== undefined && (
        <ListFeedCard card={reading.value} testID={testID} kicker={kicker} />
      )}
    </FeedPageGround>
  );
}

interface ListFeedCardProps {
  card: AnyEntryCard;
  testID: string;
  kicker: string;
}

/** A read card of a list's Feed, with its Entry's slots, whose toasts sit over it. */
function ListFeedCard({ card, testID, kicker }: ListFeedCardProps) {
  const slots = useEntrySlots(card);
  const { bottom } = useSafeAreaInsets();
  const openEntryScreen = useOpenEntry();
  return (
    <EntryCard
      card={card}
      slots={slots}
      // A Word's Synonym opens its Word over the list, whose Feed keeps its place under it;
      // a Synonym Row's members open nothing here.
      onOpenWord={
        card.kind === 'word'
          ? (wordId) => {
              const back = encodeURIComponent(card.model.lemma);
              openEntryScreen(wordId, `/search/${wordId}?back=${back}`);
            }
          : undefined
      }
      kicker={kicker}
      // Right under the back tile's row, on the same page as in the Feed, with no tab bar under it.
      page={{ testID, under: bottom }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingLeft: space[3],
    paddingRight: space[5],
    paddingBottom: space[2],
  },
  back: { flex: 1 },
  pager: { flex: 1, overflow: 'hidden' },
});
