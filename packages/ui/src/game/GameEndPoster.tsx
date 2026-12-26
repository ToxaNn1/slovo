import { gameEndOutcome, type CurrentGame, type GameEnd, type ReportableRound } from '@slovo/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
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
import {
  blockGap,
  gameMotion,
  minTouchTarget,
  resultLayout,
  space,
  typeRoles,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { ResultNumber, ResultPanel } from './ResultPanel';
import { ToReviewLine } from './ToReviewLine';
import { GameReview } from './GameReview';
import { FlyIn } from './FlyIn';
import { useCountUp } from './useCountUp';
import { useOutcomeFeedback } from './useGameFeedback';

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
 * over the buttons (A-11, A-22). No arrow stands over the buttons: it read as «tap
 * Ще раз!» (owner, 08.12). When «Огляд раундів» and its first row do not fit whole
 * under the tiles, the first screen ends on the line «Огляд раундів» right over the
 * buttons instead, the panel giving up its height for it, and the Review starts wholly
 * below the fold; a tap on the line scrolls down to it (owner pass 08.12: no title
 * peeking cut). The line fades out while the Review's heading is on screen (owner, 08.12).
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
  onReportRound,
  mascot,
}: {
  /** The Game just over. */
  game: CurrentGame;
  /** How it ended. */
  end: GameEnd;
  /** The best result, the Game just over included. */
  bestResult: number | undefined;
  onAgain: () => void;
  /** Opens the Games hub, or the list a List Game came from («До списку»). */
  onToGames: () => void;
  /** Whether the Game Review follows the result (`gameReview`); none, heading included, when no Round was played. */
  review: boolean;
  /** «Погане питання?» on a pick Round's row of the Game Review; none while Mistake Reports are off. */
  onReportRound?: ((round: ReportableRound) => void) | undefined;
  /** The Mascot at the Game's end, drawn for the red panel; none without it. */
  mascot?: ReactNode;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, form } = useEdition();
  const keyInk = useSchemeColors('light').ink;
  const words = strings.game;
  // The Core says whether the Game was won on target; the win plays once, as the poster arrives.
  const won = gameEndOutcome(end);
  const onTarget = won !== undefined;
  useOutcomeFeedback(won);

  // Time runs out under the reader's finger: «Ще раз!» stands where the last option stood, so a tap
  // meant for that option would start a new Game over this result.
  const timeUp = end.kind === 'time-up';
  const held = useRef(timeUp);
  useEffect(() => {
    if (!timeUp) return undefined;
    const hold = setTimeout(() => {
      held.current = false;
    }, gameMotion.endHold.duration);
    return () => {
      clearTimeout(hold);
    };
  }, [timeUp]);
  const unlessHeld = (act: () => void) => () => {
    if (!held.current) act();
  };

  const shownRight = useCountUp(end.right, gameMotion.countUp.duration);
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
  // How far the poster is scrolled, as the line «Огляд раундів» needs it.
  const [scrolled, setScrolled] = useState(0);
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
      // «з 4 влучань»: the noun follows the Rounds played, not the hits. A Game that ran out
      // with no answer has nothing to count, and never says «0 з 0» (QA 10.12).
      line={
        end.played === 0
          ? undefined
          : fill(form(finish.hits, end.played), {
              count: String(shownRight),
              total: String(end.played),
            })
      }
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

  // Whether the Review's heading «Огляд раундів», at its top, is on screen scrolled `y` down.
  const inSightAt = (y: number) => room !== undefined && reviewTop < y + room;
  // While it is, the line that leads to it fades out (owner, 08.12).
  const headingInSight = toReview && inSightAt(scrolled);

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
          onLayout={(event) => {
            const { height } = event.nativeEvent.layout;
            setRoom((now) => (now === height ? now : height));
          }}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            // Only whether the heading is in sight matters, so a scroll that keeps it renders nothing.
            const { y } = nativeEvent.contentOffset;
            setScrolled((now) => (inSightAt(now) === inSightAt(y) ? now : y));
          }}
          onContentSizeChange={(_, height) => {
            setContentHeight(height);
          }}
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
                <ToReviewLine
                  shown={!headingInSight}
                  onPress={scrollToReview}
                  onHeight={(height) => {
                    setLinkHeight((now) => (now === height ? now : height));
                  }}
                />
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
                onReportRound={onReportRound}
                onTitleLayout={(height) => {
                  setReviewTitleHeight((now) => (now === height ? now : height));
                }}
              />
            </View>
          ) : null}
        </ScrollView>
      </View>
      {/* «Ще раз!» the main action across the screen, «До ігор» across under it (owner, 15.11),
          under the poster as it scrolls, so a short screen shows both (app pass 06.12). */}
      <View testID="game-end-actions" style={styles.actions}>
        <Button testID="game-again" label={words.finals.again} onPress={unlessHeld(onAgain)} />
        <Button
          variant="neutral"
          testID="game-to-games"
          label={game.list === undefined ? words.finals.toGames : words.flashcards.end.toList}
          onPress={unlessHeld(onToGames)}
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
  // The first screen's rest under the panel, so «Огляд раундів» stands at its foot.
  fold: { flexGrow: 1 },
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
