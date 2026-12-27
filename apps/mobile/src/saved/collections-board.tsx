import { MascotAs } from '@/mascot-as';
import { fill } from '@slovo/contracts';
import { withoutStress } from '@slovo/core';
import {
  CollectionCard,
  collectionCard,
  CollectionMenuSheet,
  CollectionNameSheet,
  CollectionShareSheet,
  DeleteCollectionSheet,
  EmptyState,
  NewCollectionCard,
  scrollToTopRoom,
  space,
  TakenOut,
  useListScroll,
  useEdition,
  useHaptics,
  useUndoToast,
} from '@slovo/ui';
import { memo, useCallback, useContext, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { editionStrings } from '@/edition/edition';
import { useOpenScreen } from '@/use-open-screen';
import { useCollectionShareSheet } from '@/saved/collection-sharing';
import { useDeleteUndoToast, useHandedDeleteUndo } from '@/saved/collection-undo';
import { useCollectionChanges, useCollectionRows } from '@/saved/collections';
import type { CollectionRowModel } from '@/saved/collections-screen';
import type { ListHeader } from '@/saved/list-header';
import { createMenuFollowUp } from '@/saved/menu-follow-up';
import { ShowOwnWordsTab, useOwnWordList } from '@/saved/own-words';
import { ListTopButton } from '@/shell/list-top';

const { collections: collectionStrings, ownWords: ownWordStrings } = editionStrings;
const strings = collectionStrings.screen;

/** What the name sheet names: a new Collection, or the one being renamed. */
type Naming = { readonly kind: 'new' } | { readonly kind: 'rename'; readonly id: string };

/** A cell of the grid: «Мої слова» first while there are any, the dashed «Нова колекція» card, then a Collection's card. */
type Cell =
  | { readonly kind: 'ownWords' }
  | { readonly kind: 'new' }
  | { readonly kind: 'collection'; readonly index: number; readonly row: CollectionRowModel };

/**
 * Collections in the board style (board 09): two columns of cards,
 * «Мої слова» first while the reader has Own Words (mock-up 10.1 Б), the dashed
 * «Нова колекція», then the Collections newest first in the
 * tones by position. A tap opens a Collection; a long press (or VoiceOver's
 * action) opens its menu, which «Мої слова» has not: share while Collection Links are on, rename in the
 * name sheet (with a toast once the sheet has slid away), delete after the delete sheet, with the undo
 * toast, also of a Collection deleted on its own screen. «Нова колекція»
 * opens the name sheet; the Collection it makes opens, empty, with a toast,
 * once the sheet has slid away. No
 * Collections and no Own Words: the empty state, whose button opens the name sheet too. Needs
 * an `UndoToastProvider` above it.
 */
export function CollectionsBoard({ header }: { header: ListHeader }) {
  const rows = useCollectionRows();
  const ownWordsShown = useOwnWordList().length > 0;
  const scroll = useListScroll<FlatList<Cell>>();
  const { list: listRef, onScroll } = scroll;
  const { create, rename, remove } = useCollectionChanges();
  const {
    available: sharingAvailable,
    open: openShareSheet,
    sheet: shareSheet,
  } = useCollectionShareSheet();
  const showToast = useUndoToast();
  const showUndo = useDeleteUndoToast();
  const haptics = useHaptics();
  useHandedDeleteUndo();
  const openScreen = useOpenScreen();
  const [naming, setNaming] = useState<Naming>();
  const [menu, setMenu] = useState<CollectionRowModel>();
  const [deleting, setDeleting] = useState<CollectionRowModel>();
  /** The Collection whose card shrinks away before it is deleted. */
  const [leaving, setLeaving] = useState<string>();
  /**
   * What follows a kept name, run once the name sheet has slid away: while the
   * sheet and its keyboard leave, they would cover the toast (owner 15.11).
   */
  const afterName = useRef<() => void>(undefined);

  // Kept from render to render, so the cards re-render only when the list changes.
  const openCollection = useCallback(
    (id: string) => {
      openScreen(`/saved/collections/${id}`);
    },
    [openScreen],
  );
  const startNew = useCallback(() => {
    afterName.current = undefined;
    setNaming({ kind: 'new' });
  }, []);
  /** What the menu chose runs once the menu has slid away: two modals do not show together. */
  const [afterMenu] = useState(() =>
    createMenuFollowUp<CollectionRowModel>({
      rename: ({ id }) => {
        setNaming({ kind: 'rename', id });
      },
      remove: setDeleting,
      share: ({ id }) => {
        openShareSheet(id);
      },
    }),
  );
  const openMenu = useCallback(
    (collection: CollectionRowModel) => {
      afterMenu.opened();
      setMenu(collection);
    },
    [afterMenu],
  );
  const choose = (chosen: (collection: CollectionRowModel) => void) => () => {
    if (menu !== undefined) chosen(menu);
    setMenu(undefined);
  };
  /** The Collection being renamed, while it is still there. */
  const renaming =
    naming?.kind === 'rename' ? rows.find((collection) => collection.id === naming.id) : undefined;

  /** Keeps the name; resolves to why it is refused, and the sheet then stays open. */
  const keepName = async (name: string): Promise<string | undefined> => {
    if (renaming !== undefined) {
      const kept = await rename(renaming.id, name);
      if (!kept.ok) return kept.refusal;
      // A name kept as it is changes nothing, so nothing is said.
      if (kept.renamed) {
        afterName.current = () => {
          showToast({ look: 'plate', message: collectionStrings.toasts.renamed });
        };
      }
      setNaming(undefined);
      return undefined;
    }
    const created = await create(name);
    if (!created.ok) return created.refusal;
    const { id } = created.collection;
    afterName.current = () => {
      openScreen(`/saved/collections/${id}?created=1`);
    };
    setNaming(undefined);
    return undefined;
  };

  const cells: readonly Cell[] =
    rows.length === 0 && !ownWordsShown
      ? []
      : [
          ...(ownWordsShown ? [{ kind: 'ownWords' as const }] : []),
          { kind: 'new' },
          // «Мої слова» takes the first tone, so no card beside it wears the same.
          ...rows.map((row, place) => ({
            kind: 'collection' as const,
            index: ownWordsShown ? place + 1 : place,
            row,
          })),
        ];

  return (
    <>
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        testID="collections"
        data={cells}
        keyExtractor={(cell) => (cell.kind === 'collection' ? cell.row.id : cell.kind)}
        numColumns={2}
        columnWrapperStyle={styles.row}
        renderItem={({ item, index }) => (
          <View style={[styles.cell, index % 2 === 0 ? styles.leftCell : styles.rightCell]}>
            {item.kind === 'ownWords' ? (
              <OwnWordsCard />
            ) : item.kind === 'new' ? (
              <NewCollectionCard testID="collections-add" label={strings.add} onPress={startNew} />
            ) : (
              <TakenOut
                as="tile"
                leaving={leaving === item.row.id}
                onGone={() => {
                  // Shrunk until it is deleted, or the card would stand whole again before it goes.
                  void remove(item.row.id).then((deleted) => {
                    setLeaving((now) => (now === item.row.id ? undefined : now));
                    if (deleted !== undefined) showUndo(deleted);
                  });
                }}
              >
                <Card
                  index={item.index}
                  collection={item.row}
                  onOpen={openCollection}
                  onMenu={openMenu}
                />
              </TakenOut>
            )}
          </View>
        )}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header(null)}
        ListEmptyComponent={
          <EmptyState
            mascot={(width) => <MascotAs state="waits" width={width} />}
            testID="collections-empty"
            title={strings.empty.title}
            message={strings.empty.message}
            action={{
              label: strings.empty.create,
              testID: 'collections-empty-create',
              onPress: startNew,
            }}
          />
        }
        contentContainerStyle={styles.content}
      />
      <ListTopButton scroll={scroll} overTabBar />
      <CollectionMenuSheet
        testID="collections-menu"
        visible={menu !== undefined}
        title={menu?.name ?? ''}
        copy={strings.menu}
        share={
          sharingAvailable && menu?.sharing !== 'none'
            ? {
                label: collectionStrings.link.share,
                disabled: menu?.sharing !== 'offered',
                disabledHint: collectionStrings.entries.empty.title,
                onPress: choose(afterMenu.chooseShare),
              }
            : undefined
        }
        onRename={choose(afterMenu.chooseRename)}
        onDelete={choose(afterMenu.chooseDelete)}
        onCancel={() => {
          setMenu(undefined);
        }}
        onDismissed={afterMenu.dismissed}
      />
      <CollectionNameSheet
        testID="collections-name"
        visible={naming?.kind === 'new' || renaming !== undefined}
        kind={renaming === undefined ? 'new' : 'rename'}
        initialName={renaming?.name}
        onSubmit={keepName}
        onClose={() => {
          setNaming(undefined);
        }}
        onDismissed={() => {
          const after = afterName.current;
          afterName.current = undefined;
          after?.();
        }}
      />
      <DeleteCollectionSheet
        testID="collections-delete"
        name={deleting?.name}
        copy={strings.confirmDelete}
        onDelete={() => {
          if (deleting !== undefined) {
            haptics.impactMedium();
            // The card shrinks away first; it is deleted, with its undo, once gone.
            setLeaving(deleting.id);
          }
          setDeleting(undefined);
        }}
        onCancel={() => {
          setDeleting(undefined);
        }}
      />
      <CollectionShareSheet testID="collections-share-sheet" {...shareSheet} />
    </>
  );
}

/** How many of the newest Own Words VoiceOver names, as a Collection's card does. */
const NAMED = 3;

/** «Мої слова» among the Collections: a tap opens its tab, or its own screen where there are no tabs. */
function OwnWordsCard() {
  const list = useOwnWordList();
  const { count } = useEdition();
  const showTab = useContext(ShowOwnWordsTab);
  const openScreen = useOpenScreen();
  const total = count(ownWordStrings.count, list.length);
  return (
    <CollectionCard
      index={0}
      testID="collection-card-own-words"
      name={ownWordStrings.title}
      count={total}
      accessibilityLabel={fill(strings.rowLabel, {
        name: ownWordStrings.title,
        count: total,
        lemmas: withoutStress(
          list
            .slice(0, NAMED)
            .map(({ text }) => text)
            .join(', '),
        ),
      })}
      onPress={showTab ?? (() => openScreen('/saved/own-words'))}
    />
  );
}

/** A Collection's card: a tap opens it, a long press its menu, which VoiceOver also offers. */
const Card = memo(function Card({
  index,
  collection,
  onOpen,
  onMenu,
}: {
  /** The card's place among the Collections, which picks its tone and its mark. */
  index: number;
  collection: CollectionRowModel;
  onOpen: (id: string) => void;
  onMenu: (collection: CollectionRowModel) => void;
}) {
  return (
    <CollectionCard
      index={index}
      testID={`collection-card-${collection.id}`}
      name={collection.name}
      count={collection.count}
      accessibilityLabel={collection.accessibilityLabel}
      onPress={() => {
        onOpen(collection.id);
      }}
      onLongPress={() => {
        onMenu(collection);
      }}
      actions={[
        {
          name: 'menu',
          accessibilityLabel: collection.moreLabel,
          onPress: () => {
            onMenu(collection);
          },
        },
      ]}
    />
  );
});

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  // The last row scrolls clear of «Нагору».
  content: { paddingBottom: scrollToTopRoom },
  // The design's side padding for Collections is 20.
  row: { marginHorizontal: space[5] },
  // Each card takes half the row, so a last card alone keeps its width.
  cell: { width: '50%', flexDirection: 'row' },
  leftCell: { paddingRight: collectionCard.gap / 2 },
  rightCell: { paddingLeft: collectionCard.gap / 2 },
  separator: { height: collectionCard.gap },
});
