import { CardTurn } from './CardTurn';
import { WordChipStage } from './WordChipStage';
import { startTransition, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '../primitives/Icon';
import { PressedTile } from '../primitives/PressedTile';
import { useEdition } from '../providers/EditionProvider';
import { useLemmaSize } from '../providers/FontSizeProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { entryPanel, iconButton, space, wedges, wordCardSide } from '../tokens';
import { AccentGround } from './AccentGround';
import { CardGroundContext } from './CardTabs';
import { useCardFeatures } from './card-features';
import { SwipeMarks, type EntrySwipe } from './SwipeMarks';
import { useStampRoom } from './stamp-cover';
import type { EntryCardProps } from './EntryCard';
import { CorrectionCardBody } from './CorrectionCard';
import { EntryCardHead, headlineOf } from './EntryCardHead';
import { IdiomCardBody } from './IdiomCard';
import { SynonymRowCardBody } from './SynonymRowCard';
import { TipCardBody } from './TipCard';
import { EntryReveal } from './reveal';
import { WordTabs } from './WordTabs';
import { firstLetter } from './WordHero';

/**
 * Entry details (XActions a4): the panel on top, cut by a slanted bottom
 * edge, under the halftone raster, with the ink back tile. A Word's panel
 * carries the giant first letter of its Lemma, the Word of the Day's kicker
 * when it is one, the Lemma, part of speech and the Pronunciation button.
 * Every other kind is headed the same way (owner 15.11): the giant first letter of its headline, its expression, dominant,
 * title or struck form, and the name of its kind under it. The meaning
 * follows on the screen's ground, with no card frame, and the corner sits at
 * the panel's top right. It never conceals the meaning.
 */
export function EntryDetails({
  card,
  back,
  onBack,
  topInset,
  bottomInset,
  onOpenCorrection,
  onOpenWord,
  onOpenSynonymRow,
  onWordHistoryShown,
  slots,
}: EntryCardProps & {
  /** The name of the screen the back tile returns to, which VoiceOver reads. */
  back: string;
  onBack: () => void;
  /** The status bar's height: the panel runs under it. */
  topInset: number;
  /** The home indicator's height: the tabbed card's tab bar keeps above it. */
  bottomInset: number;
}) {
  const lemmaSize = useLemmaSize();
  const { colors, fontFamilies } = useTokens();
  const { sourceTab } = useCardFeatures();
  const swipe = slots?.swipe;
  const ofFiles = typeof fontFamilies.word === 'object';
  // The tab bar stands at the screen's foot (owner 08.11), over the home indicator's room.
  const foot = bottomInset;
  // The frame runs a little past the screen's foot, into the room under the bar, so
  // the bar stands lower (owner 14.11).
  const drop = Math.min(entryPanel.tabBarDrop, bottomInset);
  // The swipe keeps room under a card that fills its page for its stamp, but the stamp
  // of a tabbed card stands raised over the bar: that room runs past the screen's foot,
  // so the bar stands where it does with no swipe, as from Saved (#2257).
  const roomUnder = useStampRoom();
  const stampRoom = swipe ? roomUnder : 0;
  // The meaning under the panel is the heaviest part to draw: it waits past the first frame,
  // so the screen's push starts on the panel alone and the body joins it a frame or two in.
  const bodyDrawn = useAfterFirstFrame();
  const body = (
    <WordChipStage card={card} chips={slots?.chips}>
      <Swiped swipe={swipe} correction={card.kind === 'correction'} fill>
        <CardTurn
          fill
          onOpenWord={onOpenWord}
          backRoom={{ top: topInset + space[2], bottom: drop + space[2] }}
        >
          <AccentGround
            id="entry-panel"
            testID="entry-panel"
            letter={firstLetter(headlineOf(card))}
            letterRole="panelLetter"
            letterAt={ofFiles ? entryPanel.letterOfFiles : entryPanel.letter}
            {...(ofFiles && { letterSize: entryPanel.letterOfFiles.size })}
            points={wedges.panel}
            letterStopsAt={entryPanel.cutAt}
            style={[styles.panel, { paddingTop: topInset + space[3] }]}
          >
            <BackTile label={back} onPress={onBack} />
            {slots !== undefined && (
              <View
                style={[styles.corner, { top: topInset + space[3] }]}
                testID={`${card.kind}-corner`}
              >
                {slots.corner}
              </View>
            )}
            <View style={styles.panelText}>
              <EntryCardHead look="panel" card={card} lemmaSize={lemmaSize} />
            </View>
          </AccentGround>
          {card.kind !== 'word' ? (
            <View testID="entry-body" style={[styles.body, styles.tabbed]}>
              {bodyDrawn && (
                <OtherKindBody key={card.entryId} card={card} onOpenWord={onOpenWord} />
              )}
            </View>
          ) : (
            <View testID="word-card" style={[styles.body, styles.tabbed]}>
              {bodyDrawn && (
                <WordTabs
                  // Another Entry opens on its first tab, not on the one picked on the last.
                  key={card.entryId}
                  card={card.model}
                  onOpenCorrection={onOpenCorrection}
                  onOpenWord={onOpenWord}
                  onOpenSynonymRow={onOpenSynonymRow}
                  onHistoryShown={onWordHistoryShown}
                  sources={sourceTab ? card.model.sourceNames : undefined}
                />
              )}
            </View>
          )}
        </CardTurn>
      </Swiped>
    </WordChipStage>
  );
  // No card lies under the tabs here: a clamped tab's last line fades into the screen's background.
  return (
    <CardGroundContext value={colors.background}>
      <EntryReveal>
        {/* The tabbed card is a fixed frame the rest of the screen's height: nothing around it
      scrolls, only an opened tab inside it. */}
        <View
          testID="entry-frame"
          style={[
            styles.scroll,
            { paddingBottom: foot },
            drop + stampRoom > 0 && { marginBottom: -(drop + stampRoom) },
          ]}
        >
          {body}
        </View>
      </EntryReveal>
    </CardGroundContext>
  );
}

/**
 * False on the first render, true from a render that follows it: a transition
 * after the first commit, so what waits for it never holds the first frame.
 */
function useAfterFirstFrame(): boolean {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    startTransition(() => {
      setAfter(true);
    });
  }, []);
  return after;
}

/** The meaning of an Entry of another kind under the panel that heads it, as its card's body without the head. */
function OtherKindBody({
  card,
  onOpenWord,
}: {
  card: Exclude<EntryCardProps['card'], { kind: 'word' }>;
  onOpenWord: ((wordId: string) => void) | undefined;
}) {
  const lemmaSize = useLemmaSize();
  switch (card.kind) {
    case 'correction':
      return <CorrectionCardBody card={card.model} lemmaSize={lemmaSize} concealed={false} />;
    case 'idiom':
      return <IdiomCardBody card={card.model} concealed={false} />;
    case 'synonymRow':
      return <SynonymRowCardBody card={card.model} onOpenWord={onOpenWord} concealed={false} />;
    case 'tip':
      return <TipCardBody card={card.model} concealed={false} />;
  }
}

/**
 * The whole content of Entry details, panel and meaning, under the side
 * swipes that set the Knowledge Mark when the screen has them.
 * Entry details never conceals the meaning, so the swipes are always on.
 */
function Swiped({
  swipe,
  correction,
  fill,
  children,
}: {
  swipe: EntrySwipe | undefined;
  correction: boolean;
  /** The tabbed card fills the rest of the screen, so the swipe grows to it. */
  fill: boolean;
  children: ReactNode;
}) {
  if (swipe === undefined) return <>{children}</>;
  return (
    <SwipeMarks swipe={swipe} concealed={false} correction={correction} fill={fill}>
      {children}
    </SwipeMarks>
  );
}

/** The ink tile with the cream chevron that goes back, in the panel's top left corner. */
function BackTile({ label, onPress }: { label: string; onPress: () => void }) {
  const { radii } = useTokens();
  const cream = useSchemeColors('light').background;
  const { voice } = useEdition();
  return (
    <View style={styles.backTile} {...voice}>
      <PressedTile
        tone="ink"
        radius={radii.tile}
        testID="entry-screen-back"
        accessibilityLabel={label}
        onPress={onPress}
        faceStyle={styles.backFace}
      >
        <Icon name="back" size={iconButton.icon} color={cream} />
      </PressedTile>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  // A tabbed Word fills the rest of the screen, its tab bar at the foot.
  tabbed: { flexGrow: 1, paddingBottom: 0 },
  panel: {
    paddingHorizontal: space[4],
    paddingBottom: entryPanel.paddingBottom,
    gap: entryPanel.kickerGap,
  },
  panelText: { paddingHorizontal: space[1], gap: space[3] },
  backTile: { alignSelf: 'flex-start' },
  // Level with the back tile, over the panel's top right (XSwipe).
  corner: { position: 'absolute', right: space[4] },
  backFace: {
    width: iconButton.side,
    height: iconButton.side,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: wordCardSide - space[1],
    paddingTop: space[1],
    paddingBottom: space[6],
    gap: entryPanel.bodyGap,
  },
});
