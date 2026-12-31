import type { EntryFeedCard, SynonymRowFeedCard, TipFeedCard } from '@slovo/core';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CardGroundContext } from './CardTabs';
import { CardTurn } from './CardTurn';
import { CardPage, type EntryCardPage } from './CardPage';
import { CorrectionCardBody } from './CorrectionCard';
import { IdiomCardBody } from './IdiomCard';
import { useCardFeatures } from './card-features';
import { EntryCardHead } from './EntryCardHead';
import { ConcealedProvider, useSelfCheck } from './self-check';
import { SynonymRowCardBody } from './SynonymRowCard';
import { TipCardBody } from './TipCard';
import { Button } from '../primitives/Button';
import { useOverCardFrameRef } from '../primitives/UndoToast';
import { SwipeMarks, type EntrySwipe } from './SwipeMarks';
import { useEdition } from '../providers/EditionProvider';
import { EntryReveal, RevealFrame } from './reveal';
import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useCompactLayout, useLemmaSize } from '../providers/FontSizeProvider';
import { compactCardPadding, entryCardFrame, wordHero } from '../tokens';
import { useCardSurface } from './card-surface';
import { WordTabs } from './WordTabs';
import { WordHero } from './WordHero';
import { WordChipStage } from './WordChipStage';
import type { WordChipsSlot } from './word-chips';

export interface EntryCardProps {
  /** The card of a Word, a Correction, an Idiom, a Synonym Row or a Tip, as the Core built it. */
  card: EntryFeedCard | SynonymRowFeedCard | TipFeedCard;
  /** Opens a linked Correction when the reader taps its form in a Word's «often said» line. */
  onOpenCorrection?: ((correctionId: string) => void) | undefined;
  /** Opens a Word when the reader taps a linked member of a Synonym Row. */
  onOpenWord?: ((wordId: string) => void) | undefined;
  /** Opens the Synonym Row a Word card names as the row the Word is a member of. */
  onOpenSynonymRow?: ((synonymRowId: string) => void) | undefined;
  /**
   * Called once a Word card's Word History is drawn, which the reader reaches
   * by scrolling; the Entry screen counts it for Analytics (ADR 0068). Keep it
   * stable across renders, as it is called again when it changes.
   */
  onWordHistoryShown?: (() => void) | undefined;
  /** The corner and the side swipes; none on a bare card. */
  slots?: EntryCardSlots | undefined;
  /** The card's place in a Category's or a Curated Collection's Feed; none in the Feed. */
  kicker?: string | undefined;
  /**
   * The page the card lays itself out on, a fixed frame the page's height
   * or, for the red card of the Word of the Day that Self-check
   * keeps closed, a scroll. None: the card alone.
   */
  page?: EntryCardPage | undefined;
}

/**
 * What an Entry card carries beside its content (XSwipe): the
 * actions in the card's top row, beside its kicker, and the side swipes that
 * set the Entry's Knowledge Mark, with its stamp and undo toast, while the
 * Knowledge switch is on. Self-check conceals them as it conceals the card.
 */
export interface EntryCardSlots {
  corner: ReactNode;
  swipe: EntrySwipe | undefined;
  /** A Word's chips that turn its card, while `wordChips` is on; else they are plain labels. */
  chips?: WordChipsSlot | undefined;
}

/**
 * The Entry card: a Word's, a Correction's, an Idiom's, a Synonym Row's or a Tip's card in the one card frame, at
 * the user's font size, with the compact layout on narrow screens, the Decor
 * slots and the corner in its top row. A card brought back for Review carries
 * the Review label on top, in one row with its kind plate. Under Self-check the card conceals its meaning
 * until the reader reveals it. Each time the card comes on screen its
 * headline's letters fly in and its details rise after them (the design's
 * reveal); under Reduce Motion it fades in once. The Edition's strings and language come
 * from the `EditionProvider`.
 */
export function EntryCard({
  card,
  onOpenCorrection,
  onOpenWord,
  onOpenSynonymRow,
  onWordHistoryShown,
  slots,
  kicker,
  page,
}: EntryCardProps) {
  const { concealed, reveal } = useSelfCheck(useCardFeatures().selfCheck);
  const framed = fixedFrame(card, concealed);
  // The red card of the closed Word of the Day keeps its plain labels.
  const chips = framed ? slots?.chips : undefined;
  const face = (
    <CardTurn fill={framed} onOpenWord={onOpenWord}>
      <EntryCardFace
        card={card}
        onOpenCorrection={onOpenCorrection}
        onOpenWord={onOpenWord}
        onOpenSynonymRow={onOpenSynonymRow}
        onWordHistoryShown={onWordHistoryShown}
        slots={slots}
        kicker={kicker}
        concealed={concealed}
        reveal={reveal}
      />
    </CardTurn>
  );
  const entry =
    slots?.swipe === undefined ? (
      face
    ) : (
      <SwipeMarks
        swipe={slots.swipe}
        concealed={concealed}
        correction={card.kind === 'correction'}
        fill={framed}
      >
        {face}
      </SwipeMarks>
    );
  const staged = (
    <WordChipStage card={card} chips={chips}>
      {entry}
    </WordChipStage>
  );
  if (page === undefined) return staged;
  return (
    <CardPage page={page} framed={framed}>
      {staged}
    </CardPage>
  );
}

/** The card itself, with its Self-check state from `EntryCard`. */
function EntryCardFace({
  card,
  onOpenCorrection,
  onOpenWord,
  onOpenSynonymRow,
  onWordHistoryShown,
  slots,
  kicker,
  concealed,
  reveal,
}: EntryCardProps & { concealed: boolean; reveal: () => void }) {
  const { strings } = useEdition();
  const surface = useCardSurface();
  const onPhoto = useOnFeedPhoto();
  const lemmaSize = useLemmaSize();
  const { sourceTab } = useCardFeatures();
  const frameRef = useOverCardFrameRef();
  const compact = useCompactLayout();
  const padding = compact ? compactCardPadding : 1;
  // The tabbed card takes the board's frame for every kind (XEntry2).
  const framed = fixedFrame(card, concealed);
  // The corner actions share the top row with the card's kicker (XSwipe bar 6), which its body draws.
  const corner =
    slots !== undefined ? (
      <View testID={`${card.kind}-corner`}>
        <ConcealedProvider value={concealed}>{slots.corner}</ConcealedProvider>
      </View>
    ) : undefined;

  // The Word of the Day is the red shout card, which draws its own reveal button;
  // only while it is closed, and once open it is the tabbed card (board p1).
  if (card.kind === 'word' && card.wordOfTheDay !== undefined && !framed)
    return (
      <EntryReveal>
        <RevealFrame testID="word-card" style={styles.hero}>
          <WordHero
            card={card.model}
            day={card.wordOfTheDay}
            lemmaSize={lemmaSize}
            onReveal={reveal}
            corner={corner}
            review={card.review === true}
          />
        </RevealFrame>
      </EntryReveal>
    );

  // A clamped tab's last line fades into the card's surface.
  return (
    <CardGroundContext value={surface.ground}>
      <EntryReveal>
        <RevealFrame
          ref={frameRef}
          testID={`${card.kind}-card`}
          style={[
            // The tabbed card takes the page's height, whatever its tab holds,
            // outlined in ink over the red offset shadow of board p1, or bare over a Feed Background.
            styles.card,
            surface.style,
            {
              borderRadius: entryCardFrame.radius,
              paddingTop: entryCardFrame.padding.top * padding,
              paddingHorizontal: entryCardFrame.padding.side * padding,
              paddingBottom: entryCardFrame.padding.bottom * padding,
              gap: entryCardFrame.gap * padding,
            },
            // Bare, it has no edge for its tab bar to keep clear of: the bar lies at the very foot.
            onPhoto && !concealed && styles.toTheFoot,
          ]}
        >
          <EntryCardHead
            look="card"
            card={card}
            lemmaSize={lemmaSize}
            concealed={concealed}
            corner={corner}
            kicker={kicker}
          />
          {card.kind === 'word' ? (
            <WordTabs
              // Another Entry opens on its first tab, not on the one picked on the last.
              key={card.entryId}
              card={card.model}
              onOpenCorrection={onOpenCorrection}
              onOpenWord={onOpenWord}
              onOpenSynonymRow={onOpenSynonymRow}
              onHistoryShown={onWordHistoryShown}
              sources={sourceTab ? card.model.sourceNames : undefined}
              disabled={concealed}
            />
          ) : card.kind === 'correction' ? (
            <CorrectionCardBody
              key={card.entryId}
              card={card.model}
              lemmaSize={lemmaSize}
              concealed={concealed}
            />
          ) : card.kind === 'idiom' ? (
            <IdiomCardBody key={card.entryId} card={card.model} concealed={concealed} />
          ) : card.kind === 'synonymRow' ? (
            <SynonymRowCardBody
              key={card.entryId}
              card={card.model}
              concealed={concealed}
              onOpenWord={onOpenWord}
            />
          ) : (
            <TipCardBody key={card.entryId} card={card.model} concealed={concealed} />
          )}
          {concealed && (
            <Button
              size="small"
              variant="neutral"
              testID={`${card.kind}-reveal`}
              // The Edition names the reveal for each kind: a Word's, an Idiom's or a row's meaning, a Correction's or a Tip's right form.
              label={
                (card.kind === 'correction' || card.kind === 'tip'
                  ? strings.correctionCard
                  : strings.wordCard
                ).reveal
              }
              onPress={reveal}
            />
          )}
        </RevealFrame>
      </EntryReveal>
    </CardGroundContext>
  );
}

/**
 * Whether the card is a fixed frame the page's height with tabs:
 * every card but the Word of the Day's while Self-check keeps it
 * closed, which is the red card until the reader reveals it.
 */
function fixedFrame(card: EntryCardProps['card'], concealed: boolean): boolean {
  return !(card.kind === 'word' && card.wordOfTheDay !== undefined && concealed);
}

const styles = StyleSheet.create({
  // The tabbed card keeps room on the right and below for its offset shadow.
  card: {
    flexGrow: 1,
    borderWidth: entryCardFrame.outline,
    marginRight: entryCardFrame.shadow,
    marginBottom: entryCardFrame.shadow,
  },
  toTheFoot: { marginBottom: 0, paddingBottom: 0 },
  hero: { borderRadius: wordHero.radius, overflow: 'hidden' },
});
