'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useHoldsRestWhile } from '../primitives/card-rest';
import { useCardFrontUp, useCardTurned } from './word-chips';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { FeedPageActions, useFeedPage } from '../primitives/FeedPage';
import { useSwipeDemo } from './swipe-demo';
import { StampCoverContext } from './stamp-cover';
import { useEdition } from '../providers/EditionProvider';
import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { swipeStampLayout } from '../tokens';
import { SwipeMarksEdges } from './SwipeMarksEdges';
import { MARK_SHARE, markText } from './SwipeMarksMotion';
import { SwipeMarksStamp } from './SwipeMarksStamp';
import { useSwipeMarksCard, useSwipeMarksCardStyle } from './use-swipe-marks-card';
import {
  useSwipeMarksMarking,
  type EntrySwipe,
  type SwipeMarksLatest,
} from './use-swipe-marks-marking';
import { useSwipeMarksPan } from './use-swipe-marks-pan';
import { useSwipeMarksStamp } from './use-swipe-marks-stamp';

export type { EntrySwipe } from './use-swipe-marks-marking';

/**
 * Wraps an Entry card in its side swipes: right marks the Entry Known, left
 * Unknown. The card follows the finger and tilts, and the mark's wedge slides
 * in from the edge it leaves, fully in where a release sets the mark: past
 * 40% of the card's width, or a fling the way the card goes. In a pager with
 * a next page the card then flies off its side in 0.3 s and the pager turns
 * to the next Entry, elsewhere it springs back, as it does on anything less,
 * a drag brought back short of the threshold or flicked back towards the
 * middle included. The undo toast shows for 4 s; its undo turns
 * back to the card and brings it in from its side, and puts the mark back once
 * the card is home. A marked card carries its
 * stamp on its bottom edge. A swipe to the mark the card already shows
 * changes nothing. Concealed under Self-check, the card takes no side swipe.
 * Under Reduce Motion the card stays in place, the wedges and stamp only fade
 * and the pager's own cross-fade turns the page. VoiceOver reads both marks
 * as actions of the card, beside its page turns.
 */
export function SwipeMarks({
  swipe,
  concealed,
  correction,
  fill = false,
  children,
}: {
  swipe: EntrySwipe;
  concealed: boolean;
  /** The card is a Correction's, whose Known stamp says the reader already says it right. */
  correction: boolean;
  /** The card is a fixed frame that takes the page's height, so the swipe grows to it. */
  fill?: boolean;
  children: ReactNode;
}) {
  const { strings } = useEdition();
  const texts = strings.knowledge.swipe;
  const reduceMotion = useReduceMotion();
  const onPhoto = useOnFeedPhoto();
  const { turnToNext, turnToNextOnUI, turnBackHere, phase } = useFeedPage();
  const onScreen = phase !== 'waiting';
  // A Card back takes no mark: the reader looks at a badge, not at the Word.
  const turned = useCardTurned();
  const frontUp = useCardFrontUp();
  const still = concealed || turned;
  /** The swipe hint's demo, which only the card on screen plays, and only while it can be swiped. */
  const swipeDemo = useSwipeDemo();
  const demo = onScreen && !still ? swipeDemo : undefined;
  const { mark, onMark, onUndo } = swipe;
  const latest = useRef<SwipeMarksLatest>({ mark, onMark, onUndo, turnToNext, turnBackHere });
  latest.current = { mark, onMark, onUndo, turnToNext, turnBackHere };

  const card = useSwipeMarksCard(onScreen);
  const stampStyle = useSwipeMarksStamp(mark, reduceMotion);
  const marking = useSwipeMarksMarking({ latest, correction, reduceMotion, card });
  const pan = useSwipeMarksPan({ concealed: still, reduceMotion, turnToNextOnUI, card, marking });
  const cardStyle = useSwipeMarksCardStyle(card.offset, demo);

  const markActions = useMemo(
    () =>
      still
        ? []
        : [
            { name: 'known', label: texts.edges.known },
            { name: 'unknown', label: texts.edges.unknown },
          ],
    [still, texts],
  );
  const { setMark } = marking;
  const onAction = useCallback(
    (name: string) => {
      if (name === 'known' || name === 'unknown') setMark(name, false);
    },
    [setMark],
  );

  /** The stamp's box height as laid out, which its tilt does not change. */
  const [stampHeight, setStampHeight] = useState(0);
  const stampCover =
    fill && mark !== undefined && stampHeight > 0 ? stampHeight + swipeStampLayout.coverReach : 0;
  const { markDistance, drag } = card;
  useHoldsRestWhile('swipe', () => {
    'worklet';
    return drag.value !== 0;
  });

  return (
    <FeedPageActions actions={markActions} onAction={onAction}>
      {/* A card that fills its page leaves room under it for the stamp, which the page would cut;
          over a Feed Background the stamp stands over the tab bar at the page's foot instead. */}
      <View
        testID="swipe-frame"
        style={[styles.frame, fill && styles.filled, fill && onPhoto && styles.toTheFoot]}
      >
        <GestureDetector gesture={pan}>
          <Animated.View
            testID="swipe-card"
            onLayout={({ nativeEvent }) => {
              if (nativeEvent.layout.width > 0)
                markDistance.value = nativeEvent.layout.width * MARK_SHARE;
            }}
            style={[fill && styles.fill, cardStyle]}
          >
            <StampCoverContext value={stampCover}>{children}</StampCoverContext>
            <SwipeMarksEdges
              drag={drag}
              markDistance={markDistance}
              demo={demo}
              reduceMotion={reduceMotion}
              labels={texts.edges}
            />
            {mark !== undefined && frontUp && (
              <SwipeMarksStamp
                text={markText(texts.stamps, mark, correction)}
                fill={fill}
                concealed={concealed}
                motion={stampStyle}
                onHeight={setStampHeight}
              />
            )}
          </Animated.View>
        </GestureDetector>
      </View>
    </FeedPageActions>
  );
}

const styles = StyleSheet.create({
  frame: { flexShrink: 1 },
  fill: { flexGrow: 1 },
  filled: { flexGrow: 1, paddingBottom: swipeStampLayout.room },
  toTheFoot: { paddingBottom: 0 },
});
