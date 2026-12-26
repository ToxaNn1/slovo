import {
  fill,
  savedHeader,
  tabTitleTop,
  SavedTabs,
  ScreenTitle,
  SearchLink,
  space,
  UndoToastProvider,
  useEdition,
  useTokens,
  type SavedTab,
} from '@slovo/ui';
import { memo, useDeferredValue, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useOpenScreen } from '@/use-open-screen';
import { useCollectionCount } from '@/saved/collections';
import { CollectionsList } from '@/saved/collections-list';
import { useFavoriteCount, useFavoriteList } from '@/saved/favorites';
import { FavoritesList } from '@/saved/favorites-list';
import { useHistoryCount, useHistoryIds } from '@/saved/history';
import { HistoryList } from '@/saved/history-list';
import { useLearningCount } from '@/saved/learning';
import { LearningList } from '@/saved/learning-list';
import type { ListHeader } from '@/saved/list-header';
import { ListPlay } from '@/saved/list-play';
import { ShowOwnWordsTab, useOwnWordCount } from '@/saved/own-words';
import { OwnWordsList } from '@/saved/own-words-list';
import { useWordOfTheDayArchiveCount } from '@/saved/word-of-the-day-archive';
import { WordOfTheDayArchiveList } from '@/saved/word-of-the-day-archive-list';
import { useQueryParam } from '@/route-params';
import { useEditionInEffect } from '@/edition/remote-switches';

const {
  favorites: favoriteStrings,
  collections: collectionStrings,
  history: historyStrings,
  learning: learningStrings,
  ownWords: ownWordStrings,
  wordOfTheDayArchive: archiveStrings,
} = editionStrings;

type ListId =
  'learning' | 'favorites' | 'own-words' | 'history' | 'collections' | 'words-of-the-day';

const LISTS = {
  learning: LearningList,
  favorites: PlayableFavorites,
  'own-words': OwnWordsList,
  history: PlayableHistory,
  collections: CollectionsList,
  'words-of-the-day': WordOfTheDayArchiveList,
} as const;

/** Favorites with «Грати» over its rows. */
function PlayableFavorites({ header }: { header: ListHeader }) {
  const entryIds = useFavoriteList().map(({ entryId }) => entryId);
  return <FavoritesList header={playable(header, entryIds)} />;
}

/** History with «Очистити», then «Грати», over its rows. */
function PlayableHistory({ header }: { header: ListHeader }) {
  return <HistoryList header={playable(header, useHistoryIds())} />;
}

/** A list's header with «Грати» under it. */
const playable =
  (header: ListHeader, entryIds: readonly string[]): ListHeader =>
  (tool) => (
    <>
      {header(tool)}
      <ListPlay entryIds={entryIds} />
    </>
  );

/** The lists shown in effect, in their order. */
function shownLists({
  learningShown,
  ownWordsShown,
  archiveShown,
}: {
  learningShown: boolean;
  ownWordsShown: boolean;
  archiveShown: boolean;
}): readonly ListId[] {
  return [
    ...(learningShown ? (['learning'] as const) : []),
    'favorites',
    ...(ownWordsShown ? (['own-words'] as const) : []),
    'history',
    'collections',
    ...(archiveShown ? (['words-of-the-day'] as const) : []),
  ];
}

/**
 * The row of tabs, a tab per list shown with its count. It reads the counts
 * itself, so a count that changes redraws the row alone, never the list under it.
 */
function SavedChips({
  lists,
  active,
  onSelect,
}: {
  lists: readonly ListId[];
  active: ListId;
  onSelect: (id: ListId) => void;
}) {
  const favorites = useFavoriteCount();
  const ownWords = useOwnWordCount();
  const collections = useCollectionCount();
  const learning = useLearningCount();
  const archive = useWordOfTheDayArchiveCount();
  const history = useHistoryCount();
  const { count } = useEdition();

  const tab = (
    id: ListId,
    strings: { title: string; cardLabel: string; count: Parameters<typeof count>[0] },
    total: number,
  ): SavedTab<ListId> => ({
    id,
    label: strings.title,
    count: total,
    accessibilityLabel: fill(strings.cardLabel, { count: count(strings.count, total) }),
  });
  const tabOf = {
    learning: () => tab('learning', learningStrings, learning),
    favorites: () => tab('favorites', favoriteStrings, favorites),
    'own-words': () => tab('own-words', ownWordStrings, ownWords),
    history: () => tab('history', historyStrings, history),
    collections: () =>
      tab(
        'collections',
        { ...collectionStrings, count: collectionStrings.collectionCount },
        collections,
      ),
    'words-of-the-day': () => tab('words-of-the-day', archiveStrings, archive),
  } satisfies Record<ListId, () => SavedTab<ListId>>;

  return (
    <SavedTabs
      testID="saved"
      tabs={lists.map((id) => tabOf[id]())}
      active={active}
      onSelect={onSelect}
    />
  );
}

/** The list a tab shows; a tab's list never redraws for the row of tabs over it. */
const ShownList = memo(function ShownList({ id }: { id: ListId }) {
  const List = LISTS[id];
  return <List header={header} />;
});

// Title, search and tabs stay outside the active list, which is drawn afresh
// for each tab, so the row of tabs keeps where the reader scrolled it.
const header: ListHeader = (tool) => (
  <>{tool !== null && <View style={styles.tool}>{tool}</View>}</>
);

/**
 * The Saved tab: its title, a search field that opens Search, and a tab per
 * list with its count: «Вчу» while Knowledge Marks are on in effect,
 * Favorites, «Мої слова» while Own Words are on in effect, History,
 * Collections, and «Слова дня» while the Word of the Day
 * archive is on in effect. The active tab's list shows under them, the first
 * tab's unless the `list` parameter names another; a tap on a tab shows its
 * list in place. Favorites and History start with «Грати» while something can
 * be played from them. Only the list scrolls; the title, search and tabs stay over it.
 */
export default function SavedScreen() {
  const inEffect = useEditionInEffect();
  const searchShown = inEffect.isFeatureEnabled('search');
  const lists = shownLists({
    learningShown: inEffect.isFeatureEnabled('knowledge'),
    ownWordsShown: inEffect.isFeatureEnabled('ownWords'),
    archiveShown: inEffect.isFeatureEnabled('wordOfTheDayArchive'),
  });
  const { colors } = useTokens();
  const openScreen = useOpenScreen();
  const list = useQueryParam('list');
  // A tapped tab is the screen's own state, not a route parameter: a parameter
  // would change the navigation state and redraw every navigator over the screen
  // on each tap (app pass 06.12). It holds until a link names another list.
  const [picked, setPicked] = useState<{
    readonly over: string | undefined;
    readonly id: ListId;
  }>();
  const wanted = picked !== undefined && picked.over === list ? picked.id : list;
  const active = lists.find((id) => id === wanted) ?? lists[0] ?? 'favorites';
  const showOwnWords = () => {
    setPicked({ over: list, id: 'own-words' });
  };
  // The tab's highlight moves at once; the list it shows mounts in a render that
  // waits for it and yields, so a long list never holds the tap's frame.
  const shownList = useDeferredValue(active);

  return (
    <SafeAreaView
      testID="saved"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.header}>
        <View style={styles.inset}>
          <ScreenTitle>{editionStrings.tabs.saved}</ScreenTitle>
        </View>
        {searchShown && (
          <View style={styles.inset}>
            <SearchLink
              testID="saved-search"
              label={editionStrings.search.placeholder}
              onPress={() => {
                openScreen('/search');
              }}
            />
          </View>
        )}
        <SavedChips
          lists={lists}
          active={active}
          onSelect={(id) => {
            setPicked({ over: list, id });
          }}
        />
      </View>
      <UndoToastProvider>
        <ShowOwnWordsTab value={showOwnWords}>
          <ShownList key={shownList} id={shownList} />
        </ShowOwnWordsTab>
      </UndoToastProvider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: savedHeader.gap, paddingTop: tabTitleTop, paddingBottom: space[2] },
  inset: { paddingHorizontal: space[5] },
  tool: { alignItems: 'flex-end', paddingHorizontal: space[5] },
});
