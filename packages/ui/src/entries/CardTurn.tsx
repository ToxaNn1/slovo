'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useContext, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useHoldRest, useHoldsRestWhile } from '../primitives/card-rest';
import { useFeedPage } from '../primitives/FeedPage';
import { PagerContext } from '../primitives/VerticalPagerContext';
import { CoveredScrollContext } from '../primitives/VerticalPagerScrollView';
import { useReduceMotion } from '../providers/useReduceMotion';
import { cardTurn, space } from '../tokens';
import { CardTurnContext, chipKey, type CardTurnState } from './word-chips';

interface CardTurnProps {
  /** The card is a fixed frame that takes the page's height. */
  fill: boolean;
  /** The room round the back on a screen with no card frame of its own, such as the Entry screen's. */
  backRoom?: { readonly top: number; readonly bottom: number } | undefined;
  onOpenWord: ((wordId: string) => void) | undefined;
  children: ReactNode;
}

/**
 * The card that a Word Chip turns: its front, `children`, and the Card back on
 * its other side. It turns about its upright axis in 350 ms on the UI thread;
 * under Reduce Motion the sides fade into each other. The front stays drawn
 * under the back, with its tab and scroll, out of reach of touches and
 * VoiceOver. A card with no Word Chips is its front alone.
 */
export function CardTurn(props: CardTurnProps) {
  const turn = useContext(CardTurnContext);
  return turn === undefined ? <>{props.children}</> : <TurningCard {...props} turn={turn} />;
}

function TurningCard({
  fill,
  backRoom,
  onOpenWord,
  turn: { chip, close, onTurnedBack, renderBack },
  children,
}: CardTurnProps & { turn: CardTurnState }) {
  const holdRest = useHoldRest();
  const onScreen = useFeedPage().phase !== 'waiting';
  const reduceMotion = useReduceMotion();
  const turned = chip !== undefined;
  /** The chip whose back is drawn, which stays until the card is front up again. */
  const [drawn, setDrawn] = useState(chip);
  if (turned && drawn !== chip) setDrawn(chip);
  // Off screen the card turns back at once, unseen.
  if (!turned && drawn !== undefined && !onScreen) setDrawn(undefined);

  const at = useSharedValue(0);
  useEffect(() => {
    at.value = onScreen ? withTiming(turned ? 1 : 0, TURN) : 0;
  }, [at, onScreen, turned]);
  // Read as the timer ends, so a render of the card meanwhile never starts the wait again.
  const turnedBack = useEffectEvent(onTurnedBack);
  useEffect(() => {
    if (turned || drawn === undefined) return;
    const timer = setTimeout(() => {
      setDrawn(undefined);
      turnedBack();
    }, cardTurn.duration);
    return () => {
      clearTimeout(timer);
    };
  }, [turned, drawn]);

  const front = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - at.value, transform: [] }
      : {
          opacity: at.value < 0.5 ? 1 : 0,
          transform: [
            { perspective: cardTurn.perspective },
            { rotateY: `${String(at.value * 180)}deg` },
          ],
        },
  );
  const back = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: at.value, transform: [] }
      : {
          opacity: at.value < 0.5 ? 0 : 1,
          transform: [
            { perspective: cardTurn.perspective },
            { rotateY: `${String((at.value - 1) * 180)}deg` },
          ],
        },
  );
  const pager = useContext(PagerContext);
  const turning = pager?.turning;
  useHoldsRestWhile('turn', () => {
    'worklet';
    return turning?.value ?? false;
  });
  // One finger of two lifted leaves the card touched.
  const lift = ({ nativeEvent }: GestureResponderEvent) => {
    if (nativeEvent.touches.length === 0) holdRest('touch', false);
  };
  return (
    <View
      testID="card-turn"
      style={fill && styles.fill}
      // The touches of everything on the card pass here on their way up.
      onTouchStart={() => {
        holdRest('touch', true);
      }}
      onTouchEnd={lift}
      onTouchCancel={lift}
    >
      <Animated.View
        testID="card-front"
        style={[fill && styles.fill, front]}
        pointerEvents={turned ? 'none' : 'auto'}
        accessibilityElementsHidden={turned}
        importantForAccessibility={turned ? 'no-hide-descendants' : 'auto'}
      >
        <CoveredScrollContext value={drawn !== undefined}>{children}</CoveredScrollContext>
      </Animated.View>
      {drawn !== undefined && (
        <Animated.View
          key={chipKey(drawn)}
          testID="card-back"
          style={[
            styles.back,
            backRoom !== undefined && [
              styles.besideNothing,
              { paddingTop: backRoom.top, paddingBottom: backRoom.bottom },
            ],
            back,
          ]}
          pointerEvents={turned ? 'auto' : 'none'}
          accessibilityElementsHidden={!turned}
          importantForAccessibility={turned ? 'auto' : 'no-hide-descendants'}
        >
          {renderBack(drawn, { onBack: close, onOpenWord })}
        </Animated.View>
      )}
    </View>
  );
}

const TURN = {
  duration: cardTurn.duration,
  easing: Easing.bezier(...cardTurn.easing),
  reduceMotion: ReduceMotion.Never,
};

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  back: { ...StyleSheet.absoluteFill },
  besideNothing: { paddingHorizontal: space[3] },
});
