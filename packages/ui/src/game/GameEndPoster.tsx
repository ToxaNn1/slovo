import type { CurrentGame, GameEnd } from '@slovo/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fill, useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { ScrollMoreHint, useScrollMore } from '../primitives/ScrollMoreHint';
import {
  blockGap,
  gameMotion,
  resultLayout,
  space,
  typeRoles,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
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
  // The scroll's height and the tiles' under the panel, as laid out.
  const [room, setRoom] = useState<number | undefined>(undefined);
  const [tilesHeight, setTilesHeight] = useState(0);
  // The panel's foot as laid out, which does not depend on the size of «ФІНІШ».
  const [footHeight, setFootHeight] = useState<number | undefined>(undefined);
  const { top } = useSafeAreaInsets();
  const panelHeight =
    room === undefined
      ? undefined
      : Math.max(0, Math.min(resultLayout.panelHeight, room - tilesHeight - blockGap - space[5]));

  // The height «ФІНІШ» has left in the panel once the rest is laid out, and the size that fills it
  // at the scale the phone's text size draws it at.
  const { fontScale } = useWindowDimensions();
  const finishRule = roleTextSize('posterResultTitle');
  const finishScale =
    'maxFontSizeMultiplier' in finishRule
      ? Math.min(fontScale, finishRule.maxFontSizeMultiplier)
      : 1;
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

  const xp = fill(finish.xpCount, { count: String(end.xp) });
  // A record of 0, as after a first Game with no right answer, is no record: no «РЕКОРД 0» tile (app pass 07.12).
  const best = bestResult === undefined || bestResult === 0 ? undefined : bestResult;
  const numbers = end.xp > 0 || best !== undefined;

  return (
    <View
      testID={`game-end-${end.kind}`}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.scroller}>
        <ScrollView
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
          onContentSizeChange={scrollMore.onContentSizeChange}
          onScroll={scrollMore.onScroll}
        >
          {panel}
          <View style={styles.body}>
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
            {review && game.played.length > 0 ? <GameReview rounds={game.played} /> : null}
          </View>
        </ScrollView>
        <ScrollMoreHint
          more={scrollMore.more}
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
