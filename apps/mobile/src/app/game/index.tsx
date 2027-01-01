import { fill } from '@slovo/contracts';
import type { GameModeOffer } from '@slovo/core';
import {
  CrosswordDayCard,
  fontScaleCap,
  GameHubBand,
  GameHubMode,
  GameRulesSheet,
  GamesTitle,
  gameHub,
  tabTitleTop,
  space,
  tightLineDrop,
  UndoToastProvider,
  useTokens,
  XpPill,
  useRevealInScroll,
  VocabularySizeCard,
} from '@slovo/ui';
import { Redirect } from 'expo-router';
import { memo, useEffect, useRef } from 'react';
import {
  type HostInstance,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useOpenScreen } from '@/use-open-screen';
import { useDailyCrosswordCard } from '@/game/daily-crossword';
import { useGameActions, useGameState } from '@/game/game';
import { useGameHub } from '@/game/game-hub';
import { GamePlay } from '@/game/game-play';
import {
  flashcardsHubRow,
  gameHubMode,
  hasGameRules,
  type GameHubModeContent,
} from '@/game/game-modes';
import { useXpLogState } from '@/progress/xp-log';
import { useShown } from '@/shown-in-effect';
import { useVocabularySizeCard } from '@/vocabulary-size/vocabulary-size';

const { game: strings, settings: settingsStrings } = editionStrings;

/**
 * The Game tab: the mode screen, a Round with its answer sheet, or the end
 * poster with its Game Review, whose «До ігор» goes back to the mode screen,
 * as the Core's Game stands, while the Game is on in effect. The Game stays in
 * the Core composition, so another tab and back finds it where it was.
 */
export default function GameScreen() {
  // Turned off remotely while the reader is on it: its tab goes, and so does the screen.
  if (!useShown().tabs.includes('game')) return <Redirect href="/" />;
  // The toasts of «Погане питання?» show over a Round.
  return (
    <UndoToastProvider>
      <Game />
    </UndoToastProvider>
  );
}

function Game() {
  const state = useGameState();
  const actions = useGameActions();
  const { colors } = useTokens();
  // A List Game plays over its list in Saved, never here.
  const current = state.current?.list === undefined ? state.current : undefined;
  return (
    <SafeAreaView
      testID="game"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {current === undefined ? (
        <UndoToastProvider>
          <ModeScreen />
        </UndoToastProvider>
      ) : (
        <GamePlay
          game={current}
          bestResult={state.bestResults[current.modeId]}
          onAgain={() => {
            void actions.start(current.modeId);
          }}
          onLeave={actions.leave}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * The mode screen, as board «Таймлайн + клини» draws it: the big title with
 * the XP, the Vocabulary Size Test's card and the Daily Crossword's while
 * each is on, which open their screens, then the modes on offer in slanted
 * bands by group, each a node on the timeline with its name and line. A tap on a row chooses it, which
 * opens it into a red card with its «Грати» and, for a mode with rules, the «i» that opens them.
 * Which row is chosen and what «Грати» does are the Core's (`GameHub`), read
 * through `useGameHub`. The new games (`NEW_GAMES`) stand in the first band,
 * and Flashcards are a row like a mode's.
 */
function ModeScreen() {
  const crossword = useDailyCrosswordCard();
  const vocabularySize = useVocabularySizeCard();
  const openScreen = useOpenScreen();
  const { mixPlace } = useShown();
  const { groups, chosen, picked, flashcardsCanStart, choose, play, openRules, rules } =
    useGameHub();
  // A mode picked near the screen's edge opens its card past it: the list follows (B-14).
  const { ref, onScroll, reveal } = useRevealInScroll();
  let place = 0;
  return (
    <View testID="game-modes" style={styles.screen}>
      <ScrollView
        ref={ref}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.modes}
      >
        <View style={styles.heading}>
          <GamesTitle>{strings.title}</GamesTitle>
          <TotalXp />
        </View>
        {vocabularySize !== undefined && (
          <View style={styles.vocabularySize}>
            <VocabularySizeCard
              testID="vocabulary-size-card"
              {...vocabularySize}
              onPress={() => {
                openScreen('/game/vocabulary-size');
              }}
            />
          </View>
        )}
        {crossword !== undefined && (
          <View style={styles.crossword}>
            <CrosswordDayCard
              testID="daily-crossword"
              title={crossword.title}
              kicker={crossword.kicker}
              state={crossword.state}
              onPress={() => {
                openScreen('/game/crossword');
              }}
            />
          </View>
        )}
        <View style={styles.bands}>
          {groups.map(({ group, title, rows }, index) => (
            <GameHubBand key={group} index={index} title={title}>
              {rows.map((row) => {
                const shared = {
                  chosen: row.id === chosen,
                  revealed: row.id === chosen && picked,
                  onReveal: reveal,
                  cascadeIndex: place++,
                  onPick: choose,
                  onPlay: play,
                };
                return row.kind === 'mode' ? (
                  <HubModeRow
                    key={row.id}
                    {...shared}
                    offer={row.offer}
                    mixPlace={mixPlace}
                    onRules={openRules}
                  />
                ) : (
                  <HubRow
                    key={row.id}
                    {...shared}
                    id={row.id}
                    row={flashcardsHubRow(flashcardsCanStart, strings)}
                  />
                );
              })}
            </GameHubBand>
          ))}
        </View>
      </ScrollView>
      <GameRulesSheet title={strings.rules.title} start={strings.rules.start} {...rules} />
    </View>
  );
}

/**
 * A mode's row on the hub. Memoised with its callbacks kept, so a pick draws
 * again only the row it leaves and the row it chooses (sim pass 03.12: every
 * row drew on each pick, ~112 ms from the tap to the swap).
 */
const HubModeRow = memo(function HubModeRow({
  offer,
  mixPlace,
  onRules,
  ...row
}: Omit<HubRowProps, 'id' | 'row' | 'onRules'> & {
  offer: GameModeOffer;
  mixPlace: ReturnType<typeof useShown>['mixPlace'];
  onRules: (modeId: string) => void;
}) {
  return (
    <HubRow
      {...row}
      id={offer.modeId}
      row={gameHubMode(offer, strings, mixPlace)}
      onRules={hasGameRules(offer.modeId, strings) ? onRules : undefined}
    />
  );
});

interface HubRowProps {
  /** What a pick keeps: the mode's id, or Flashcards' own. */
  id: string;
  row: GameHubModeContent;
  chosen: boolean;
  /** Chosen by a tap here, so its card scrolls into sight. */
  revealed: boolean;
  onReveal: (row: HostInstance | null) => void;
  cascadeIndex: number;
  onPick: (id: string) => void;
  onPlay: (id: string) => void;
  /** Opens the mode's rules, from its chosen card's «i»; none for a row with no rules. */
  onRules?: ((id: string) => void) | undefined;
}

/** A row of the hub, a mode's or Flashcards': a tap picks it, and once picked by a tap it scrolls into sight. */
function HubRow({
  id,
  row,
  chosen,
  revealed,
  onReveal,
  cascadeIndex,
  onPick,
  onPlay,
  onRules,
}: HubRowProps) {
  const shown = useRef<HostInstance>(null);
  useEffect(() => {
    if (revealed) onReveal(shown.current);
  }, [revealed, onReveal]);
  return (
    <View ref={shown} collapsable={false}>
      <GameHubMode
        testID={`game-mode-${id}`}
        {...row}
        mark={chosen ? 'chosen' : row.mark}
        play={strings.hubRow.play}
        cascadeIndex={cascadeIndex}
        onChoose={() => {
          onPick(id);
        }}
        onPlay={() => {
          onPlay(id);
        }}
        rules={
          onRules === undefined
            ? undefined
            : {
                label: strings.rules.open,
                onOpen: () => {
                  onRules(id);
                },
              }
        }
      />
    </View>
  );
}

/**
 * The XP earned in all beside the title, while the XP log is on and the
 * reader has not hidden the counters. It stands on the middle of the title's
 * capitals: iOS draws the title's tight line `tightLineDrop` high, scaled with
 * the title's text size, so the pill rises by as much.
 */
function TotalXp() {
  const { total } = useXpLogState();
  const { fontScale } = useWindowDimensions();
  if (!useShown().xpBar) return null;
  const count = String(total);
  const rise =
    Platform.OS === 'ios'
      ? tightLineDrop('gamesTitle') * Math.min(fontScale, fontScaleCap.text)
      : 0;
  return (
    <View style={{ transform: [{ translateY: -rise }] }}>
      <XpPill
        testID="games-xp"
        text={fill(strings.xp, { count })}
        label={fill(settingsStrings.profile.totalXp, { count })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  modes: { paddingTop: tabTitleTop, paddingBottom: space[8] },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
    paddingHorizontal: space[5],
    paddingBottom: space[4],
  },
  vocabularySize: { paddingHorizontal: space[4], paddingBottom: space[4] },
  crossword: { paddingHorizontal: space[4] },
  bands: { paddingTop: gameHub.band.firstTop },
});
