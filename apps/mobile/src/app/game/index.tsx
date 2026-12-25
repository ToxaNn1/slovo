import { fill } from '@slovo/contracts';
import type { GameModeOffer } from '@slovo/core';
import {
  CrosswordDayCard,
  fontScaleCap,
  GameEndPoster,
  GameHubBand,
  GameHubMode,
  GameRound,
  GameRulesSheet,
  GamesTitle,
  gameHub,
  tabTitleTop,
  space,
  tightLineDrop,
  UndoToastProvider,
  useTokens,
  useUndoToast,
  XpPill,
  useRevealInScroll,
  VocabularySizeCard,
} from '@slovo/ui';
import { Redirect } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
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
import {
  useGameActions,
  useGameState,
  useHoldGame,
  usePauseInBackground,
  useTimeLeft,
} from '@/game/game';
import { useRoundReport } from '@/game/round-report';
import {
  chosenGameMode,
  gameHubMode,
  gameModeGroups,
  gameModeStrings,
  gameModeToast,
} from '@/game/game-modes';
import { gameRulesSeen, seeGameRules } from '@/game/game-rules-seen';
import { keepGameMode, keptGameMode } from '@/game/kept-game-mode';
import { MascotAs } from '@/mascot/mascot';
import { useXpLogState } from '@/progress/xp-log';
import { useShown } from '@/shown-in-effect';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useVocabularySizeCard } from '@/vocabulary-size/vocabulary-size';

const { game: strings, settings: settingsStrings } = editionStrings;

/**
 * The Game tab: the mode screen, a Round with its answer sheet, or the end
 * poster with its Game Review, whose «До ігор» goes back to the mode screen,
 * as the Core's Game stands, while the Game is on in effect. A timed Game's
 * timer ticks, and stops while the app is in the
 * background. The Game stays in the Core composition, so another tab and back
 * finds it where it was.
 * A Round's question stands on the ground and the Mascot beside it while
 * their switches are on.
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
  const inEffect = useEditionInEffect();
  const { colors } = useTokens();
  // «Вийти з гри?» holds the Game while it asks: a timed Game's clock stops (QA 10.12).
  const [exitAsked, setExitAsked] = useState(false);
  // «Погане питання?» holds it too while its sheet is open, so its Round waits for it to close.
  const report = useRoundReport(actions.hold);
  usePauseInBackground();
  useHoldGame(exitAsked);
  const { current } = state;
  const end = current?.end;

  const timeLeft = useTimeLeft(current?.time);
  const countdownLeft = useTimeLeft(current?.status === 'playing' ? current.countdown : undefined);
  return (
    <SafeAreaView
      testID="game"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {current === undefined ? (
        <UndoToastProvider>
          <ModeScreen modes={state.modes} onStart={actions.start} />
        </UndoToastProvider>
      ) : end !== undefined ? (
        <GameEndPoster
          game={current}
          end={end}
          bestResult={state.bestResults[current.modeId]}
          onAgain={() => {
            void actions.start(current.modeId);
          }}
          onToGames={actions.leave}
          review={inEffect.isFeatureEnabled('gameReview')}
          onReportRound={report.onReportRound}
          mascot={
            // The board's Mascot: glad for «ВЛУЧНО!», sad for «НЕ ЗДАВАЙСЯ!» and «Розминка!».
            <MascotAs state={end.kind !== 'lives-over' && end.onTarget ? 'happy' : 'sad'} onRed />
          }
        />
      ) : (
        <GameRound
          game={current}
          timeLeft={timeLeft}
          countdownLeft={countdownLeft}
          title={gameModeStrings(strings.modes, current.modeId).title}
          label={gameModeStrings(strings.modes, current.modeId).roundLabel}
          onAnswer={actions.answer}
          onNext={actions.next}
          onLeave={actions.leave}
          onExitAsked={setExitAsked}
          onOpenLetter={actions.openLetter}
          mascot={
            inEffect.isFeatureEnabled('gameRoundMascot')
              ? ({ state, width }) => <MascotAs state={state} width={width} />
              : undefined
          }
          onWaitFor={actions.waitFor}
          onReportRound={report.onReportRound}
        />
      )}
      {report.sheet}
    </SafeAreaView>
  );
}

/**
 * The mode screen, as board «Таймлайн + клини» draws it: the big title with
 * the XP, the Vocabulary Size Test's card and the Daily Crossword's while
 * each is on, which open their screens, then the modes on offer in slanted bands by group, each a node on the
 * timeline with its name and line. A tap on a row chooses its mode, which
 * opens into a red card; its «Грати» starts a Game. The mode picked last is
 * kept on the device, so the hub opens on it after a Game, another tab or a
 * new app run while it can start; otherwise the first mode that can start is
 * chosen. Behind `gameModeToast`, «Грати» on a mode that
 * can't start shows a toast instead. A mode with rules shows them before its
 * first Game on the device, once; after that its chosen card's «i» opens them,
 * and their one button starts a Game.
 */
function ModeScreen({
  modes,
  onStart,
}: {
  modes: readonly GameModeOffer[];
  /** Starts a Game of the mode, and says whether one started. */
  onStart: (modeId: string) => Promise<boolean>;
}) {
  const crossword = useDailyCrosswordCard();
  const vocabularySize = useVocabularySizeCard();
  const openScreen = useOpenScreen();
  const showToast = useUndoToast();
  const toast = useEditionInEffect().isFeatureEnabled('gameModeToast');
  const { mixPlace } = useShown();
  const [kept] = useState(() => keptGameMode());
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const chosen = chosenGameMode(modes, { picked, kept });
  // The mode whose rules show, before its first Game or from its card's «i»; kept while their
  // sheet slides away, so it leaves with its lines.
  const [rulesOf, setRulesOf] = useState<GameModeOffer | undefined>(undefined);
  const [rulesOpen, setRulesOpen] = useState(false);
  // The mode «Почати» starts once the sheet is off the screen, which goes with this one.
  const starting = useRef<GameModeOffer>(undefined);
  const rules =
    rulesOf === undefined ? undefined : gameModeStrings(strings.modes, rulesOf.modeId).rules;
  const start = useCallback(
    (offer: GameModeOffer) => {
      const warmingUp = () => {
        showToast({ message: gameModeToast(offer, modes, strings, mixPlace), brief: true });
      };
      if (!offer.canStart) {
        if (toast) warmingUp();
        return;
      }
      // An offer planned before the Entries went short starts no Game: the toast says so.
      void onStart(offer.modeId).then((started) => {
        if (toast && !started) warmingUp();
      });
    },
    [modes, mixPlace, onStart, showToast, toast],
  );
  const openRules = useCallback((offer: GameModeOffer) => {
    setRulesOf(offer);
    setRulesOpen(true);
  }, []);
  const play = useCallback(
    (offer: GameModeOffer) => {
      const unseen =
        offer.canStart &&
        gameModeStrings(strings.modes, offer.modeId).rules !== undefined &&
        !gameRulesSeen(offer.modeId);
      if (unseen) openRules(offer);
      else start(offer);
    },
    [openRules, start],
  );
  const pick = useCallback((modeId: string) => {
    setPicked(modeId);
    keepGameMode(modeId);
  }, []);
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
          {gameModeGroups(modes, strings).map(({ group, title, offers }, index) => (
            <GameHubBand
              key={group}
              index={index}
              title={title}
              tag={group === 'new' ? strings.hubRow.newTag : undefined}
            >
              {offers.map((offer) => (
                <HubModeRow
                  key={offer.modeId}
                  offer={offer}
                  chosen={offer.modeId === chosen}
                  revealed={offer.modeId === chosen && offer.modeId === picked}
                  onReveal={reveal}
                  mixPlace={mixPlace}
                  cascadeIndex={place++}
                  onPick={pick}
                  onPlay={play}
                  onRules={openRules}
                />
              ))}
            </GameHubBand>
          ))}
        </View>
      </ScrollView>
      <GameRulesSheet
        visible={rulesOpen && rules !== undefined}
        title={strings.rules.title}
        rules={rules ?? []}
        start={strings.rules.start}
        onStart={() => {
          if (rulesOf === undefined) return;
          seeGameRules(rulesOf.modeId);
          starting.current = rulesOf;
          setRulesOpen(false);
        }}
        onClose={() => {
          setRulesOpen(false);
        }}
        onDismissed={() => {
          const offer = starting.current;
          starting.current = undefined;
          if (offer !== undefined) start(offer);
        }}
      />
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
  chosen,
  revealed,
  onReveal,
  mixPlace,
  cascadeIndex,
  onPick,
  onPlay,
  onRules,
}: {
  offer: GameModeOffer;
  chosen: boolean;
  /** Chosen by a tap here, so its card scrolls into sight. */
  revealed: boolean;
  onReveal: (row: HostInstance | null) => void;
  mixPlace: ReturnType<typeof useShown>['mixPlace'];
  cascadeIndex: number;
  onPick: (modeId: string) => void;
  onPlay: (offer: GameModeOffer) => void;
  /** Opens the mode's rules, from its chosen card's «i». */
  onRules: (offer: GameModeOffer) => void;
}) {
  const row = gameHubMode(offer, strings, mixPlace);
  const hasRules = gameModeStrings(strings.modes, offer.modeId).rules !== undefined;
  const shown = useRef<HostInstance>(null);
  useEffect(() => {
    if (revealed) onReveal(shown.current);
  }, [revealed, onReveal]);
  return (
    <View ref={shown} collapsable={false}>
      <GameHubMode
        testID={`game-mode-${offer.modeId}`}
        {...row}
        mark={chosen ? 'chosen' : row.mark}
        play={strings.hubRow.play}
        cascadeIndex={cascadeIndex}
        onChoose={() => {
          onPick(offer.modeId);
        }}
        onPlay={() => {
          onPlay(offer);
        }}
        rules={
          hasRules
            ? {
                label: strings.rules.open,
                onOpen: () => {
                  onRules(offer);
                },
              }
            : undefined
        }
      />
    </View>
  );
});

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
