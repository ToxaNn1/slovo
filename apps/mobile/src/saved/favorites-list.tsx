import { MascotAs } from '@/mascot-as';
import { withoutStress, type Favorite, type FavoritesOrder } from '@slovo/core';
import {
  CollectionSheet,
  EmptyState,
  EntryRow,
  FavoritesOrderSheet,
  FavoritesToolbar,
  fill,
  scrollToTopRoom,
  SelectionBar,
  TakenOut,
  useEdition,
  useHaptics,
  useListScroll,
  UndoToastProvider,
  useUndoToast,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import { useEditionInEffect } from '@/edition/remote-switches';
import { keep } from '@/keep';
import { refusalText } from '@/saved/collection-refusal';
import { useCollectionList } from '@/saved/collections';
import {
  useFavorite,
  useFavoriteList,
  useFavoritesInOrder,
  useFavoritesMany,
} from '@/saved/favorites';
import { useComposition } from '@/composition';
import { useShell } from '@/shell-value';

import { editionStrings } from '@/edition/edition';
import { useOpenEntry } from '@/entry-ahead';
import { dayChip } from '@/saved/added-on';
import type { ListHeader } from '@/saved/list-header';
import { ListTopButton } from '@/shell/list-top';

const { favorites: strings, collections: collectionStrings } = editionStrings;
const ORDERS: readonly FavoritesOrder[] = ['newest', 'oldest', 'alphabet'];

/**
 * A row of Favorites: a tap opens the Entry screen, the swipe action takes the
 * Entry out, and the row folds away; while rows are picked (`choice` given), a
 * tap ticks it instead.
 */
function FavoriteRow({
  favorite: { entryId, row, addedAt },
  choice,
  onTick,
}: {
  favorite: Favorite;
  choice?: boolean | undefined;
  onTick: (entryId: string) => void;
}) {
  const { remove } = useFavorite(entryId);
  const openEntry = useOpenEntry();
  const [leaving, setLeaving] = useState(false);
  return (
    <TakenOut
      as="row"
      leaving={leaving}
      onGone={() => {
        // Folded until the change is kept, or the row would stand whole again before it goes.
        void remove().then(() => {
          setLeaving(false);
        });
      }}
    >
      <EntryRow
        row={row}
        day={dayChip(addedAt)}
        choice={choice}
        onPress={() => {
          if (choice === undefined) openEntry(entryId, `/saved/favorites/${entryId}`);
          else onTick(entryId);
        }}
        actions={[
          {
            name: 'remove',
            label: strings.remove,
            accessibilityLabel: fill(strings.removeLabel, { title: withoutStress(row.title) }),
            tone: 'destructive',
            onPress: () => {
              setLeaving(true);
            },
          },
        ]}
      />
    </TakenOut>
  );
}

interface ListProps {
  header: ListHeader;
  /** Whether the list ends at the tab bar, as on the Saved screen; the bar hides on Favorites' own. */
  overTabBar?: boolean;
}

/**
 * Favorites (board 09): every Entry the reader keeps, each row with its
 * meaning and the day it was added on a chip. A tap opens the Entry screen; a
 * swipe (or the VoiceOver action) takes the Entry out. An empty list leads
 * back to the Feed. With `favoritesSelect` (mock-up 10.3 А) the order above
 * the list is the reader's, kept on the device, and «Вибрати» ticks several
 * rows to put in a Collection or take out, with one undo.
 */
export function FavoritesList({ header, overTabBar = true }: ListProps) {
  return (
    <UndoToastProvider>
      <FavoritesBody header={header} overTabBar={overTabBar} />
    </UndoToastProvider>
  );
}

function FavoritesBody({ header, overTabBar }: Required<ListProps>) {
  const tools = useEditionInEffect().isFeatureEnabled('favoritesSelect');
  const ordered = useFavoritesInOrder();
  const newestFirst = useFavoriteList();
  const list = tools ? ordered.list : newestFirst;
  const router = useRouter();
  const scroll = useListScroll<FlatList<Favorite>>();
  const { list: listRef, onScroll: onListScroll } = scroll;
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [filing, setFiling] = useState(false);
  const many = useFavoritesMany();
  const showToast = useUndoToast();
  const haptics = useHaptics();
  const { count } = useEdition();
  const compositionOpening = useShell().composition;
  const collections = useCollectionList();
  // A row the list no longer holds (taken out elsewhere) counts as unticked.
  const ticked =
    chosen === null
      ? []
      : list.filter(({ entryId }) => chosen.has(entryId)).map(({ entryId }) => entryId);
  const choosing = tools && chosen !== null;

  const tick = (entryId: string) => {
    haptics.selection();
    setChosen((was) => {
      const next = new Set(was);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  };

  const removeTicked = async () => {
    const removed = await many.removeMany(ticked);
    setChosen(null);
    if (removed.length === 0) return;
    showToast({
      look: 'plate',
      message: count(strings.select.removed, removed.length),
      action: {
        label: collectionStrings.toasts.undo,
        onPress: () => {
          haptics.selection();
          // The latest composition, which a reopen in the toast's seconds may have replaced.
          void keep(
            'Favorites',
            compositionOpening.latest().then((open) => open.favorites.restore(removed)),
          );
        },
      },
    });
  };

  const toolbar = tools ? (
    <FavoritesToolbar
      order={strings.order[ordered.order]}
      orderLabel={fill(strings.order.label, { order: strings.order[ordered.order] })}
      onOrder={() => {
        setOrdering(true);
      }}
      select={
        list.length === 0
          ? undefined
          : {
              label: choosing ? strings.select.done : strings.select.start,
              onPress: () => {
                setChosen(choosing ? null : new Set());
              },
            }
      }
    />
  ) : null;
  const withCount = (action: string) =>
    ticked.length === 0
      ? action
      : fill(strings.select.withCount, { action, count: String(ticked.length) });

  return (
    <>
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onListScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        testID="favorites"
        data={list}
        extraData={chosen}
        keyExtractor={(favorite) => favorite.entryId}
        // Each batch of rows is a commit of its own: a few rows at a time over about three
        // screens around the visible one, in place of ten rows a batch over ten screens,
        // so the rows that follow the tab's first frame never hold a frame long.
        windowSize={7}
        maxToRenderPerBatch={4}
        renderItem={({ item }) => (
          <FavoriteRow
            favorite={item}
            choice={choosing ? chosen.has(item.entryId) : undefined}
            onTick={tick}
          />
        )}
        ListHeaderComponent={header(toolbar)}
        ListEmptyComponent={
          <EmptyState
            mascot={(width) => <MascotAs state="sleeps" width={width} />}
            testID="favorites-empty"
            title={strings.empty.title}
            message={strings.empty.message}
            action={{
              label: strings.empty.toFeed,
              testID: 'favorites-to-feed',
              onPress: () => {
                router.navigate('/');
              },
            }}
          />
        }
        contentContainerStyle={styles.content}
      />
      {choosing ? (
        <SelectionBar
          count={ticked.length}
          overTabBar={overTabBar}
          toCollection={{
            label: withCount(strings.select.toCollection),
            testID: 'favorites-to-collection',
            onPress: () => {
              setFiling(true);
            },
          }}
          remove={{
            label: withCount(strings.select.remove),
            testID: 'favorites-remove-chosen',
            onPress: () => {
              void removeTicked();
            },
          }}
        />
      ) : (
        <ListTopButton scroll={scroll} overTabBar />
      )}
      {tools && (
        <FavoritesOrderSheet
          visible={ordering}
          title={strings.order.title}
          options={ORDERS.map((order) => ({ order, label: strings.order[order] }))}
          chosen={ordered.order}
          onChoose={(order) => {
            setOrdering(false);
            ordered.setOrder(order);
          }}
          onClose={() => {
            setOrdering(false);
          }}
        />
      )}
      {choosing && (
        <TickedCollectionSheet
          visible={filing}
          ticked={ticked}
          title={count(strings.select.chosen, ticked.length)}
          collections={collections}
          onClose={() => {
            setFiling(false);
          }}
          // The rows stay ticked until the sheet has slid away, as it is drawn for them.
          onDismissed={() => {
            setChosen(null);
          }}
        />
      )}
    </>
  );
}

/**
 * The «До колекції» sheet for the ticked rows: a Collection is ticked when it
 * holds all of them; a tick files them all in it, an untick takes them all out,
 * and a new Collection is made with them all.
 */
function TickedCollectionSheet({
  visible,
  ticked,
  title,
  collections,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  ticked: readonly string[];
  title: string;
  collections: ReturnType<typeof useCollectionList>;
  onClose: () => void;
  onDismissed: () => void;
}) {
  const { collections: open } = useComposition();
  return (
    <CollectionSheet
      visible={visible}
      entryTitle={title}
      collections={collections}
      isFiled={(collectionId) =>
        ticked.length > 0 && ticked.every((entryId) => open.has(collectionId, entryId))
      }
      onToggle={(collectionId, filed) => {
        void keep(
          'Collections',
          filed
            ? open.addMany(collectionId, ticked)
            : Promise.all(ticked.map((entryId) => open.remove(collectionId, entryId))).then(
                () => 0,
              ),
        );
      }}
      onCreate={async (name) => {
        const result = await open.create(name);
        if (!result.ok) return refusalText(collectionStrings.sheet.refusal, result.reason);
        await keep('Collections', open.addMany(result.collection.id, ticked));
        return undefined;
      }}
      onClose={onClose}
      onDismissed={onDismissed}
    />
  );
}

const styles = StyleSheet.create({
  // The list grows to the screen, so an empty state sits in the middle of it.
  // The last row scrolls clear of «Нагору».
  content: { flexGrow: 1, paddingBottom: scrollToTopRoom },
});
