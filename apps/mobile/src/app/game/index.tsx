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
import { useFlashcardsOffer } from '@/game/flashcards';
import { useGameActions, useGameState } from '@/game/game';
import { GamePlay } from '@/game/game-play';
import {
  chosenGameMode,
  gameHubGroups,
  gameHubMode,
  gameModeStrings,
  gameModeToast,
  gameRules,
  type GameHubModeContent,
} from '@/game/game-modes';
import { gameRulesSeen, seeGameRules } from '@/game/game-rules-seen';
import { keepGameMode, keptGameMode } from '@/game/kept-game-mode';
import { FLASHCARDS_ROW } from '@/game/new-games';
import { useXpLogState } from '@/progress/xp-log';
import { useShown } from '@/shown-in-effect';
import { useEditionInEffect } from '@/edition/remote-switches';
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
          <ModeScreen modes={state.modes} onStart={actions.start} />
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
 * bands by group, each a node on the timeline with its name and line. A tap on a row chooses its mode, which
 * opens into a red card; its «Грати» starts a Game. The mode picked last is
 * kept on the device, so the hub opens on it after a Game, another tab or a
 * new app run while it can start; otherwise the first mode that can start is
 * chosen. Behind `gameModeToast`, «Грати» on a mode that
 * can't start shows a toast instead. A mode with rules shows them before its
 * first Game on the device, once; after that its chosen card's «i» opens them,
 * and their one button starts a Game. The new games
 * (`NEW_GAMES`) stand in the first band. Flashcards, while on in effect, are a
 * row like a mode's, and open on their own screen.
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
  const flashcards = useFlashcardsOffer();
  const flashcardsChosen =
    flashcards !== undefined &&
    (picked === FLASHCARDS_ROW ||
      (picked === undefined && kept === FLASHCARDS_ROW && flashcards.canStart));
  const chosen = flashcardsChosen ? FLASHCARDS_ROW : chosenGameMode(modes, { picked, kept });
  // The mode whose rules show, before its first Game or from its card's «i»; kept while their
  // sheet slides away, so it leaves with its lines.
  const [rulesOf, setRulesOf] = useState<GameModeOffer | undefined>(undefined);
  const [rulesOpen, setRulesOpen] = useState(false);
  // The mode «Почати» starts once the sheet is off the screen, which goes with this one.
  const starting = useRef<GameModeOffer>(undefined);
  const rules = rulesOf === undefined ? undefined : gameRules(rulesOf.modeId, strings);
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
          {gameHubGroups(modes, strings, { flashcards: flashcards !== undefined }).map(
            ({ group, title, tag, rows }, index) => (
              <GameHubBand key={group} index={index} title={title} tag={tag}>
                {rows.map((row) => {
                  if (row.kind === 'mode') {
                    const { id, offer } = row;
                    return (
                      <HubModeRow
                        key={id}
                        offer={offer}
                        chosen={id === chosen}
                        revealed={id === chosen && id === picked}
                        onReveal={reveal}
                        mixPlace={mixPlace}
                        cascadeIndex={place++}
                        onPick={pick}
                        onPlay={play}
                        onRules={openRules}
                      />
                    );
                  }
                  if (flashcards === undefined) return null;
                  return (
                    <HubRow
                      key={row.id}
                      id={row.id}
                      row={{
                        glyph: strings.flashcards.glyph,
                        title: strings.flashcards.title,
                        line: strings.flashcards.oneLiner,
                        note: flashcards.canStart ? undefined : strings.flashcards.tooFew,
                        mark: flashcards.canStart ? 'fresh' : 'locked',
                      }}
                      chosen={flashcardsChosen}
                      revealed={flashcardsChosen && picked === FLASHCARDS_ROW}
                      onReveal={reveal}
                      cascadeIndex={place++}
                      onPick={pick}
                      onPlay={() => {
                        void flashcards.start().then((started) => {
                          if (started) openScreen('/game/flashcards');
                          else showToast({ message: strings.flashcards.tooFew, brief: true });
                        });
                      }}
                    />
                  );
                })}
              </GameHubBand>
            ),
          )}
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
  mixPlace,
  onPlay,
  onRules,
  ...row
}: Omit<HubRowProps, 'id' | 'row' | 'onPlay' | 'onRules'> & {
  offer: GameModeOffer;
  mixPlace: ReturnType<typeof useShown>['mixPlace'];
  onPlay: (offer: GameModeOffer) => void;
  onRules: (offer: GameModeOffer) => void;
}) {
  const hasRules = gameModeStrings(strings.modes, offer.modeId).rules !== undefined;
  return (
    <HubRow
      {...row}
      id={offer.modeId}
      row={gameHubMode(offer, strings, mixPlace)}
      onPlay={() => {
        onPlay(offer);
      }}
      onRules={
        hasRules
          ? () => {
              onRules(offer);
            }
          : undefined
      }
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
  onPlay: () => void;
  /** Opens the mode's rules, from its chosen card's «i»; none for a row with no rules. */
  onRules?: (() => void) | undefined;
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
        onPlay={onPlay}
        rules={onRules === undefined ? undefined : { label: strings.rules.open, onOpen: onRules }}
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
