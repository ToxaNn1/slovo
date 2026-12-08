import type { CurrentGame, GameEnd } from '@slovo/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fill, useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { Icon } from '../primitives/Icon';
import { ScrollMoreHint, useScrollMore } from '../primitives/ScrollMoreHint';
import {
  blockGap,
  gameMotion,
  minTouchTarget,
  pressedFade,
  resultLayout,
  scrollMoreHint,
  space,
  typeRoles,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { ResultNumber, ResultPanel } from './ResultPanel';
import { GameReview } from './GameReview';
import { FlyIn } from './FlyIn';
import { useCountUp } from './useCountUp';
import { useGameHaptics } from './useGameHaptics';

/** The huge «ФІНІШ» on the red panel (board 06): the result title's face, over twice its size. */
const FINISH_SIZE = Math.round(typeRoles.resultTitle.size * 2.2);

/**
 * The end poster of a Game (spec #1674, brought to the board by spec #1880),
 * over the red panel of the result screen. A finished Game and a time-up get
 * the huge turned «ФІНІШ» flying in (a time-up goes straight to it, ADR 0197),
 * then «ВЛУЧНО!» at 60% right or more, else «НЕ ЗДАВАЙСЯ!»; the right answers out of those played;
 * the framed «НОВИЙ РЕКОРД!» stamp once the Game beat the record; the XP and
 * Best result tiles. A Game that lost its last Life gets the same poster as a finished Game short of its target,
 * «ФІНІШ» and «НЕ ЗДАВАЙСЯ!» with the tiles (board «slogo game last», owner
 * 15.11). The Game Review follows, then «Ще раз!» across the screen and
 * «До ігор» across under it; no «До стрічки» (owner, 15.11). A Game on target arrives with the success haptic.
 * The right answers count up from 0 (app pass 07.12). The panel gives up its
 * board height on a short screen so the XP and Best result tiles show whole
 * over the buttons, and while more lies below, a fading sign says so (A-11, A-22).
 * When «Огляд раундів» and its first row do not fit whole under the tiles, the first
 * screen ends on the line «Огляд раундів ↓» right over the buttons instead, the panel
 * giving up its height for it, and the Review starts wholly below the fold; a tap on the
 * line scrolls down to it (owner pass 08.12: no title peeking cut under an arrow).
 * The stamp stands over the title beside the Mascot, in the room the Mascot
 * leaves there; when the panel's foot still leaves «ФІНІШ» less than its
 * height, «ФІНІШ» shrinks to the height left, never under the result title's
 * size (app pass 08.12, №6).
 */
export function GameEndPoster({
  game,
  end,
  bestResult,
  onAgain,
  onToGames,
  review,
  mascot,
}: {
  /** The Game just over. */
  game: CurrentGame;
  /** How it ended. */
  end: GameEnd;
  /** The best result, the Game just over included. */
  bestResult: number | undefined;
  onAgain: () => void;
  /** Opens the Games hub. */
  onToGames: () => void;
  /** Whether the Game Review follows the result (`gameReview`); none, heading included, when no Round was played. */
  review: boolean;
  /** The Mascot at the Game's end, drawn for the red panel; none without it. */
  mascot?: ReactNode;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, form } = useEdition();
  const keyInk = useSchemeColors('light').ink;
  const words = strings.game;
  const onTarget = end.kind !== 'lives-over' && end.onTarget;
  const gameHaptics = useGameHaptics();
  // Whether the success has played, so only the poster's arrival plays it.
  const played = useRef(false);

  useEffect(() => {
    if (!onTarget || played.current) return;
    played.current = true;
    gameHaptics.win();
  }, [onTarget, gameHaptics]);

  const shownRight = useCountUp(end.right, gameMotion.countUp.duration);
  const scrollMore = useScrollMore(space[5]);
  const reduceMotion = useReduceMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  // The scroll's height, its content's and the tiles' under the panel, as laid out.
  const [room, setRoom] = useState<number | undefined>(undefined);
  const [contentHeight, setContentHeight] = useState(0);
  const [tilesHeight, setTilesHeight] = useState(0);
  // The panel's foot as laid out, which does not depend on the size of «ФІНІШ».
  const [footHeight, setFootHeight] = useState<number | undefined>(undefined);
  // «Огляд раундів» over the rows, the line that leads to it and where the Review starts, as laid out.
  const [reviewTitleHeight, setReviewTitleHeight] = useState<number | undefined>(undefined);
  const [linkHeight, setLinkHeight] = useState<number>(minTouchTarget);
  const [reviewTop, setReviewTop] = useState(0);
  const { top } = useSafeAreaInsets();

  // The height «ФІНІШ» has left in the panel once the rest is laid out, and the size that fills it
  // at the scale the phone's text size draws it at.
  const { fontScale } = useWindowDimensions();
  const finishRule = roleTextSize('posterResultTitle');
  const finishScale =
    'maxFontSizeMultiplier' in finishRule
      ? Math.min(fontScale, finishRule.maxFontSizeMultiplier)
      : 1;

  const xp = fill(words.finish.xpCount, { count: String(end.xp) });
  // A record of 0, as after a first Game with no right answer, is no record: no «РЕКОРД 0» tile (app pass 07.12).
  const best = bestResult === undefined || bestResult === 0 ? undefined : bestResult;
  const numbers = end.xp > 0 || best !== undefined;
  const reviewed = review && game.played.length > 0;
  const tilesRoom = numbers ? tilesHeight + blockGap : 0;
  // The panel at the board's height, or taller for its text, with the tiles, «Огляд раундів»
  // and one row under it: whether they all fit the first screen. None of it depends on which way
  // the screen ends, so the choice never flips back once made.
  const boardPanel = Math.max(
    resultLayout.panelHeight,
    top + FINISH_SIZE * finishScale + (footHeight ?? 0),
  );
  const toReview =
    reviewed &&
    room !== undefined &&
    reviewTitleHeight !== undefined &&
    boardPanel + tilesRoom + space[4] + reviewTitleHeight + space[1] + minTouchTarget > room;
  const panelHeight =
    room === undefined
      ? undefined
      : toReview
        ? Math.max(0, Math.min(resultLayout.panelHeight, room - tilesRoom - linkHeight))
        : Math.max(0, Math.min(resultLayout.panelHeight, room - tilesHeight - blockGap - space[5]));
  const finishSize =
    panelHeight === undefined || footHeight === undefined
      ? FINISH_SIZE
      : Math.min(
          FINISH_SIZE,
          Math.max(typeRoles.resultTitle.size, (panelHeight - top - footHeight) / finishScale),
        );

  const upper = (text: string) => text.toLocaleUpperCase(voice.accessibilityLanguage);
  const finish = words.finish;
  // The board heads every end the same, a Game that lost its last Life «НЕ ЗДАВАЙСЯ!» like one short of its target.
  const panel = (
    <ResultPanel
      title={upper(onTarget ? finish.won : finish.more)}
      // «з 4 влучань»: the noun follows the Rounds played, not the hits.
      line={fill(form(finish.hits, end.played), {
        count: String(shownRight),
        total: String(end.played),
      })}
      mascot={mascot}
      onFootLayout={(height) => {
        setFootHeight((now) => (now === height ? now : height));
      }}
      {...(panelHeight === undefined ? {} : { minHeight: panelHeight })}
      overTitle={
        end.newBest ? (
          <View testID="game-end-new-best" style={[styles.stamp, { borderColor: keyInk }]}>
            <Text
              {...roleTextSize('eyebrow')}
              {...voice}
              style={[typeStyle('eyebrow', tokens), { color: keyInk }]}
            >
              {upper(finish.newBest)}
            </Text>
          </View>
        ) : undefined
      }
      banner={
        <View style={styles.banner}>
          <FlyIn testID="game-end-finish">
            <Text
              {...roleTextSize('posterResultTitle')}
              {...voice}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                typeStyle('posterResultTitle', tokens),
                { fontSize: finishSize, lineHeight: finishSize },
                { color: keyInk },
              ]}
            >
              {upper(finish.title)}
            </Text>
          </FlyIn>
        </View>
      }
      testID="game-end-panel-foot"
    />
  );

  const scrollToReview = () => {
    const bottom = Math.max(0, contentHeight - (room ?? 0));
    scroll.current?.scrollTo({ y: Math.min(reviewTop, bottom), animated: !reduceMotion });
  };

  return (
    <View
      testID={`game-end-${end.kind}`}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.scroller}>
        <ScrollView
          ref={scroll}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          testID="game-end-scroll"
          contentContainerStyle={styles.scrolled}
          scrollEventThrottle={16}
          onLayout={(event) => {
            scrollMore.onLayout(event);
            const { height } = event.nativeEvent.layout;
            setRoom((now) => (now === height ? now : height));
          }}
          onContentSizeChange={(width, height) => {
            scrollMore.onContentSizeChange(width, height);
            setContentHeight(height);
          }}
          onScroll={scrollMore.onScroll}
        >
          <View testID="game-end-first-screen" style={toReview ? { minHeight: room } : null}>
            {panel}
            <View style={[styles.body, toReview ? styles.fold : null]}>
              {/* A Game that earned no XP shows no «+0 XP» tile (app pass 06.12). */}
              {numbers ? (
                <View
                  style={styles.numbers}
                  onLayout={({ nativeEvent }) => {
                    const { height } = nativeEvent.layout;
                    setTilesHeight((now) => (now === height ? now : height));
                  }}
                >
                  {end.xp > 0 ? (
                    <ResultNumber
                      testID="game-end-xp"
                      value={xp}
                      label={finish.xp}
                      spoken={`${finish.xp}: ${xp}`}
                    />
                  ) : null}
                  {best === undefined ? null : (
                    <ResultNumber
                      testID="game-end-best"
                      value={String(best)}
                      label={finish.best}
                      spoken={`${finish.best}: ${String(best)}`}
                    />
                  )}
                </View>
              ) : null}
              {toReview ? (
                <Pressable
                  testID="game-end-to-review"
                  accessibilityRole="button"
                  accessibilityLabel={words.finals.review}
                  {...voice}
                  onPress={scrollToReview}
                  onLayout={({ nativeEvent }) => {
                    const { height } = nativeEvent.layout;
                    setLinkHeight((now) => (now === height ? now : height));
                  }}
                  style={({ pressed }) => [styles.toReview, { opacity: pressed ? pressedFade : 1 }]}
                >
                  <Text
                    {...roleTextSize('eyebrow')}
                    numberOfLines={1}
                    style={[typeStyle('eyebrow', tokens), { color: colors.ink }]}
                  >
                    {words.finals.review}
                  </Text>
                  <View style={styles.arrow}>
                    <Icon name="up" color={colors.ink} size={scrollMoreHint.arrow} />
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
          {reviewed ? (
            <View
              testID="game-end-review"
              style={[styles.review, numbers ? styles.reviewUnderTiles : null]}
              onLayout={({ nativeEvent }) => {
                const { y } = nativeEvent.layout;
                setReviewTop((now) => (now === y ? now : y));
              }}
            >
              <GameReview
                rounds={game.played}
                onTitleLayout={(height) => {
                  setReviewTitleHeight((now) => (now === height ? now : height));
                }}
              />
            </View>
          ) : null}
        </ScrollView>
        <ScrollMoreHint
          more={scrollMore.more && !toReview}
          color={colors.background}
          ink={colors.ink}
          testID="game-end-more"
        />
      </View>
      {/* «Ще раз!» the main action across the screen, «До ігор» across under it (owner, 15.11),
          under the poster as it scrolls, so a short screen shows both (app pass 06.12). */}
      <View testID="game-end-actions" style={styles.actions}>
        <Button testID="game-again" label={words.finals.again} onPress={onAgain} />
        <Button
          variant="neutral"
          testID="game-to-games"
          label={words.finals.toGames}
          onPress={onToGames}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroller: { flex: 1 },
  scrolled: { flexGrow: 1, paddingBottom: space[5] },
  body: { paddingHorizontal: space[5], gap: blockGap },
  // The first screen's rest under the panel, so «Огляд раундів ↓» stands at its foot.
  fold: { flexGrow: 1 },
  // «Огляд раундів ↓» across the foot of the first screen, a whole tap target.
  toReview: {
    marginTop: 'auto',
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  // The «up» arrow turned over.
  arrow: { transform: [{ rotate: '180deg' }] },
  review: { paddingHorizontal: space[5] },
  reviewUnderTiles: { marginTop: blockGap },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: resultLayout.numbersGap },
  // The huge «ФІНІШ» over the title, at the panel's left.
  banner: { paddingHorizontal: space[5], alignItems: 'flex-start' },
  stamp: {
    borderWidth: 3,
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    alignSelf: 'flex-start',
    transform: [{ rotate: '-4deg' }],
  },
  actions: {
    gap: space[3],
    paddingHorizontal: space[5],
    paddingTop: space[3],
    paddingBottom: space[8] + space[2],
  },
});
