import { MascotAs } from '@/mascot-as';
import { fill } from '@slovo/contracts';
import type { Collection, CollectionItem } from '@slovo/core';
import {
  CollectionHeader,
  CollectionMenuSheet,
  CollectionNameSheet,
  CollectionShareButton,
  CollectionWordRow,
  CollectionShareSheet,
  DeleteCollectionSheet,
  EmptyState,
  scrollToTopRoom,
  space,
  UndoToastProvider,
  useEdition,
  useHaptics,
  useListScroll,
  useTokens,
  useUndoToast,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useCollectionChanges, useCollectionItems } from '@/saved/collections';
import { sharingOf } from '@/saved/collections-screen';
import { useCollectionShareSheet } from '@/saved/collection-sharing';
import { handDeleteUndo } from '@/saved/collection-undo';
import { ListPlay } from '@/saved/list-play';
import { createMenuFollowUp } from '@/saved/menu-follow-up';
import { ListTopButton } from '@/shell/list-top';
import { useOpenEntry } from '@/entry-ahead';
import { useOpenScreen } from '@/use-open-screen';

const { collections: collectionStrings } = editionStrings;
const strings = collectionStrings.screen;
const { toasts } = collectionStrings;

/**
 * A Collection in the board style (board 09): the back tile and
 * «⋯» over the Collection's name and «N слів», «Грати» when something can start from it, its Entries and Own Words newest first as
 * rows with a chevron, and «Поділитися посиланням» at the foot while
 * Collection Links are on and the Collection holds an Entry (Own Words never
 * leave in a link, so with them alone nothing offers one). «⋯» opens the
 * Collection menu (share in the share sheet, rename in the name sheet,
 * delete after the delete sheet, which goes back to Collections, where the
 * toast offers the undo); a rename says so in a toast, and so does the Collection just
 * made (`created`). A tap on a row opens its Entry's or Own Word's screen; a swipe takes the
 * Entry out of this Collection only, its row folding away, with a toast whose
 * «Скасувати» puts it back. An empty Collection says so. A Collection the
 * reader has not, by a link to one never made or one deleted elsewhere, says
 * it is gone over «Назад»; the one this screen deletes stays drawn as it
 * leaves, and the one just made is drawn while it is on its way.
 */
export function CollectionBoardScreen({
  collectionId,
  created,
}: {
  collectionId: string;
  /** The Collection was just made: the screen says so in a toast. */
  created: boolean;
}) {
  return (
    <UndoToastProvider>
      <Board collectionId={collectionId} created={created} />
    </UndoToastProvider>
  );
}

const itemId = (item: CollectionItem) =>
  item.kind === 'entry' ? item.entryId : item.word.ownWordId;

function Board({ collectionId, created }: { collectionId: string; created: boolean }) {
  const { collection, items, remove: removeItem, putBack } = useCollectionItems(collectionId);
  const haptics = useHaptics();
  const { rename, remove } = useCollectionChanges();
  const {
    available: sharingAvailable,
    open: openShareSheet,
    sheet: shareSheet,
  } = useCollectionShareSheet();
  const { colors } = useTokens();
  const { count } = useEdition();
  const showToast = useUndoToast();
  const router = useRouter();
  const openEntry = useOpenEntry();
  const openScreen = useOpenScreen();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  /** Whether the rename's toast waits for the name sheet to slide away, which would cover it (owner 15.11). */
  const toastAfterRename = useRef(false);
  const [deleting, setDeleting] = useState(false);
  /** Whether this screen deleted its Collection and is leaving: no redirect while it goes. */
  const [deleted, setDeleted] = useState(false);
  /** What the menu chose runs once the menu has slid away: two modals do not show together. */
  const [afterMenu] = useState(() =>
    createMenuFollowUp<Collection>({
      rename: () => {
        setRenaming(true);
      },
      remove: () => {
        setDeleting(true);
      },
      share: ({ id }) => {
        openShareSheet(id);
      },
    }),
  );
  /** Whether the toast of the Collection just made is still to show. */
  const toAnnounce = useRef(created);
  useEffect(() => {
    if (!toAnnounce.current || collection === undefined) return;
    toAnnounce.current = false;
    showToast({ look: 'plate', message: fill(toasts.created, { name: collection.name }) });
  }, [collection, showToast]);

  const name = collection?.name ?? '';
  const shown = collection === undefined ? [] : items;
  const scroll = useListScroll<FlatList<CollectionItem>>();
  const { bottom } = useSafeAreaInsets();
  const sharing = !sharingAvailable || collection === undefined ? 'none' : sharingOf(collection);
  const shareShown = sharing === 'offered' && collection !== undefined;
  const { list: listRef, onScroll } = scroll;
  const leave = useCallback(() => {
    if (router.canDismiss()) router.back();
    else router.replace('/saved/collections');
  }, [router]);
  /** Whether the Collection has been drawn here: the one just made waits for it, and is gone only after. */
  const [seen, setSeen] = useState(false);
  if (collection !== undefined && !seen) setSeen(true);
  // The Collections are open in memory behind the composition's gate, so an id they lack is one
  // the reader has not (an old Spotlight item, a stale link, a delete elsewhere): the screen says
  // so in place, with no navigation on its own, which a cold start from a link could lose. The
  // Collection just made may not be there yet, and the one this screen deletes stays drawn as it leaves.
  const gone = collection === undefined && !deleted && (seen || !created);
  const choose = (chosen: (collection: Collection) => void) => () => {
    if (collection !== undefined) chosen(collection);
    setMenuOpen(false);
  };

  if (gone) return <GoneCollection onBack={leave} />;

  return (
    <SafeAreaView
      testID="collection"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {/* The head stays put over the list, so its tiles are never cut by the status bar (07.12). */}
      <CollectionHeader
        name={name}
        count={count(strings.wordCount, shown.length)}
        back={{ testID: 'collection-back', label: editionStrings.back, onPress: leave }}
        menu={
          collection === undefined
            ? undefined
            : {
                testID: 'collection-menu-button',
                label: fill(strings.moreLabel, { name }),
                open: menuOpen,
                onPress: () => {
                  afterMenu.opened();
                  setMenuOpen(true);
                },
              }
        }
      />
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        data={shown}
        keyExtractor={itemId}
        renderItem={({ item }) => (
          <CollectionWordRow
            item={item}
            collectionName={name}
            onPress={() => {
              if (item.kind === 'entry')
                openEntry(item.entryId, `/saved/collections/${collectionId}/${item.entryId}`);
              else openScreen(`/saved/own-words/${item.word.ownWordId}`);
            }}
            onRemove={() => {
              haptics.selection();
              const removed = removeItem(itemId(item));
              showToast({
                look: 'plate',
                message: toasts.removed,
                action: {
                  label: toasts.undo,
                  onPress: () => {
                    haptics.selection();
                    putBack(itemId(item));
                  },
                },
              });
              return removed;
            }}
          />
        )}
        ListHeaderComponent={
          // Own Words are no Entries, so nothing starts from them.
          <ListPlay
            entryIds={shown.flatMap((item) => (item.kind === 'entry' ? [item.entryId] : []))}
          />
        }
        ListEmptyComponent={
          collection === undefined ? undefined : (
            <EmptyState
              mascot={(width) => <MascotAs state="waits" width={width} />}
              testID="collection-empty"
              title={collectionStrings.entries.empty.title}
              message={collectionStrings.entries.empty.message}
            />
          )
        }
        contentContainerStyle={[
          styles.content,
          !shareShown && { paddingBottom: scrollToTopRoom + bottom },
        ]}
      />
      <ListTopButton scroll={scroll} />
      {shareShown && (
        <CollectionShareButton
          testID="collection-share"
          label={collectionStrings.link.share}
          onPress={() => {
            openShareSheet(collection.id);
          }}
        />
      )}
      <CollectionMenuSheet
        testID="collection-menu"
        visible={menuOpen}
        title={name}
        copy={strings.menu}
        share={
          sharing !== 'none'
            ? {
                label: collectionStrings.link.share,
                disabled: sharing === 'empty',
                disabledHint: collectionStrings.entries.empty.title,
                onPress: choose(afterMenu.chooseShare),
              }
            : undefined
        }
        onRename={choose(afterMenu.chooseRename)}
        onDelete={choose(afterMenu.chooseDelete)}
        onCancel={() => {
          setMenuOpen(false);
        }}
        onDismissed={afterMenu.dismissed}
      />
      <CollectionNameSheet
        testID="collection-rename"
        visible={renaming && collection !== undefined}
        kind="rename"
        initialName={name}
        onSubmit={async (newName) => {
          const kept = await rename(collectionId, newName);
          if (!kept.ok) return kept.refusal;
          // A name kept as it is changes nothing, so nothing is said.
          toastAfterRename.current = kept.renamed;
          setRenaming(false);
          return undefined;
        }}
        onClose={() => {
          setRenaming(false);
        }}
        onDismissed={() => {
          if (!toastAfterRename.current) return;
          toastAfterRename.current = false;
          showToast({ look: 'plate', message: toasts.renamed });
        }}
      />
      <DeleteCollectionSheet
        testID="collection-delete"
        name={deleting ? name : undefined}
        copy={strings.confirmDelete}
        onDelete={() => {
          haptics.impactMedium();
          setDeleting(false);
          setDeleted(true);
          void remove(collectionId).then((deleted) => {
            if (deleted !== undefined) handDeleteUndo(deleted);
          });
          leave();
        }}
        onCancel={() => {
          setDeleting(false);
        }}
      />
      <CollectionShareSheet testID="collection-share-sheet" {...shareSheet} />
    </SafeAreaView>
  );
}

/** A Collection the reader has not: what happened, and «Назад», where the Collection would be. */
function GoneCollection({ onBack }: { onBack: () => void }) {
  const { colors } = useTokens();
  return (
    <SafeAreaView
      testID="collection-gone"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <EmptyState
        mascot={(width) => <MascotAs state="sleeps" width={width} />}
        title={collectionStrings.entries.gone.title}
        message={collectionStrings.entries.gone.message}
        action={{ testID: 'collection-gone-back', label: editionStrings.back, onPress: onBack }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: space[8] },
});
