import type { AnyEntryCard, Composition, EntryLinkSource } from '@slovo/core';
import { EntryDetails, onFill, UndoToastProvider, useTokens } from '@slovo/ui';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposition, useCompositionRead } from '../composition';
import { ReadFailed } from '../read-failed';
import { ScreenStatusBarOver, stackStatusBar } from '../status-bar';
import { useShell } from '../shell-value';
import { playAsk } from './card-ask';
import { ShownCardFeatures } from './card-features';
import { entryReadAhead, forgetEntryAhead, useOpenEntry } from '../entry-ahead';
import { useEntrySlots, type AskedToShare } from './entry-actions';

/**
 * The Entry screen a list opens: Entry details, the panel with the back
 * tile to the screen before, named `back`, over the Entry and its action row. It shows the Entry by id
 * whether or not the list still holds it, so it stays open when a tap on the
 * heart takes the Entry out, until the reader goes back. A Correction a Word
 * card links opens as the next Entry screen of the same stack, its link
 * back named for the Word, and so does the Synonym Row a Word card names; a
 * Word a member of a Synonym Row links opens the same way, its link back
 * named as this screen's. Opening it never makes the
 * Entry Seen, unless it
 * opens from a notification or the widget; the large widget's link and the
 * medium widget's ▶ also read its Word once as the card shows, and the
 * widget's share button opens its share sheet. Hiding its
 * Entry hides it and keeps the screen open, with the undo toast.
 */
export function EntryScreen({
  entryId,
  back,
  openedFrom,
  inSaved = false,
  route,
  playOnOpen = false,
  shareOnOpen = false,
}: {
  entryId: string;
  back: string;
  /**
   * The stack's Entry route, such as `/saved/favorites`: this screen's path without its
   * Entry, where the Entries it links open. Given, not read from the path, so a push or a
   * pop over the screen never draws it again.
   */
  route: string;
  /** Opened from a tab of Saved: the card takes no side swipes, its mark set from the «⋯» sheet. */
  inSaved?: boolean;
  /**
   * Where outside the app it opened from, if it did: the Entry is Seen, in
   * History and today is an Active Day. A Search result opens through its
   * own way in, which makes nothing Seen (`search`). On any way in, an id the Language Pack doesn't
   * have opens the Feed, such as a plain link's or a Spotlight result's to an
   * Entry a pack update took out.
   */
  openedFrom?: EntryLinkSource | 'search' | undefined;
  /** Whether the card reads its Word once as it shows: the widget's link asked to play it. */
  playOnOpen?: boolean;
  /** Whether the card opens its share sheet as it shows: the widget's share button asked to share it. */
  shareOnOpen?: boolean;
}) {
  const { colors } = useTokens();
  const { top, bottom } = useSafeAreaInsets();
  const router = useRouter();
  const openEntryScreen = useOpenEntry();
  // `null` once read for an id the Language Pack doesn't have. A screen the tabs keep in
  // hiding loses its id: it asks for nothing, or it would go «Назад» from under another screen.
  const read = useCallback(
    async (open: Composition) =>
      entryId === '' ? undefined : ((await openEntry(open, entryId, openedFrom)) ?? null),
    [entryId, openedFrom],
  );
  // A tap that opened it read the card first, so the card mounts before the push slides.
  const composition = useShell().composition;
  const open = useComposition();
  const [ahead] = useState(() =>
    openedFrom === undefined || openedFrom === 'search' ? entryReadAhead(open, entryId) : undefined,
  );
  useEffect(() => {
    forgetEntryAhead(entryId);
  }, [entryId]);
  // Asked before the card mounts, so its first draw reads the Word; dropped if it never did.
  const [dropPlay] = useState(() => (playOnOpen ? playAsk.ask(entryId) : undefined));
  useEffect(() => dropPlay, [dropPlay]);
  const [shareAsked, setShareAsked] = useState(shareOnOpen);
  const askedToShare = {
    asked: shareAsked,
    done: () => {
      setShareAsked(false);
    },
  };
  const reading = useCompositionRead(read, 'Could not open the Entry', undefined, ahead);
  const [shown, setShown] = useState<AnyEntryCard | null>();
  if (reading.status === 'ready' && reading.value !== shown) setShown(reading.value);
  // While a composition opened again reads the card, as over a Patch found on the return to
  // the foreground, the card shown stays: gone for a moment, it would cut the Word it reads.
  const card = reading.status === 'failed' ? undefined : shown;
  // An Entry the pack has not, as a link from outside may name, leaves the reader where
  // they were, a Game round too (app pass 07.12, B-36); the app's start only with nothing under it.
  useEffect(() => {
    if (card !== null) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [card, router]);
  // The Word History drawn is the history opened for Analytics (ADR 0068), once per Entry:
  // «Історія» draws it again on every return to the tab and at each smaller size.
  const historyCountedFor = useRef<string | undefined>(undefined);
  const onWordHistoryShown = useCallback(() => {
    const open = composition.state;
    if (open.status !== 'ready' || historyCountedFor.current === entryId) return;
    historyCountedFor.current = entryId;
    void open.value.analytics.wordHistoryOpened(entryId);
  }, [composition, entryId]);

  const overAccent = colors.onAccent === onFill ? 'light' : 'dark';
  return (
    <UndoToastProvider>
      <View testID="entry-screen" style={[styles.screen, { backgroundColor: colors.background }]}>
        {reading.status === 'failed' && (
          <ReadFailed
            back={{ testID: 'entry-back', label: back }}
            onRetry={reading.retry}
            testID="entry-error"
          />
        )}
        {/* The accent behind the status bar while the card is not drawn, slides or turns. The card's
            panel covers it, so the top of its giant letter shows: hidden, a «Т» read as a plain
            rectangle (review 29.12). */}
        <View
          testID="entry-status-band"
          pointerEvents="none"
          style={[styles.statusBand, { height: top, backgroundColor: colors.accent }]}
        />
        {/* The status bar sits on the accent in both Themes, in the light or the dark text the Colour
            Set writes in there. The stack asks iOS again each time the screen comes back in view,
            over the Theme-in-effect style every other screen sets (QA 10.12). */}
        <Stack.Screen options={stackStatusBar(overAccent)} />
        <ScreenStatusBarOver style={overAccent} />
        {card?.entryId === entryId && (
          <SlottedEntryDetails
            card={card}
            swipes={!inSaved}
            askedToShare={askedToShare}
            back={back}
            onBack={() => {
              // An Entry a link opened at launch has nothing under it: «Стрічка» opens the Feed (QA 10.12).
              if (router.canGoBack()) router.back();
              else router.navigate('/feed');
            }}
            topInset={top}
            bottomInset={bottom}
            onOpenCorrection={(correctionId) => {
              const word = card.kind === 'word' ? card.model.lemma : back;
              openEntryScreen(
                correctionId,
                `${route}/${correctionId}?back=${encodeURIComponent(word)}`,
              );
            }}
            onOpenWord={(wordId) => {
              // From a Word's Synonym the way back is that Word, as from its Synonym Row.
              const from = card.kind === 'word' ? card.model.lemma : back;
              openEntryScreen(wordId, `${route}/${wordId}?back=${encodeURIComponent(from)}`);
            }}
            onOpenSynonymRow={(synonymRowId) => {
              const word = card.kind === 'word' ? card.model.lemma : back;
              openEntryScreen(
                synonymRowId,
                `${route}/${synonymRowId}?back=${encodeURIComponent(word)}`,
              );
            }}
            onWordHistoryShown={onWordHistoryShown}
          />
        )}
      </View>
    </UndoToastProvider>
  );
}

/**
 * Entry details with the Entry's action row, or its corner and side swipes;
 * with `swipes` false, the corner alone.
 */
function SlottedEntryDetails({
  swipes,
  askedToShare,
  ...props
}: Omit<ComponentProps<typeof EntryDetails>, 'slots'> & {
  swipes: boolean;
  askedToShare: AskedToShare;
}) {
  const slots = useEntrySlots(props.card, askedToShare);
  return (
    <ShownCardFeatures place="entry">
      <EntryDetails {...props} slots={!swipes ? { ...slots, swipe: undefined } : slots} />
    </ShownCardFeatures>
  );
}

/** The Entry card, opened through the composition's path for where it opened from. */
function openEntry(
  composition: Composition,
  entryId: string,
  openedFrom: EntryLinkSource | 'search' | undefined,
): Promise<AnyEntryCard | undefined> {
  switch (openedFrom) {
    case 'search':
      return composition.openedFromSearch(entryId);
    case 'notification':
      return composition.openedFromNotification(entryId);
    case 'widget':
      return composition.widget.opened(entryId);
    case undefined:
      return composition.entryCard(entryId);
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  statusBand: { position: 'absolute', top: 0, left: 0, right: 0 },
});
