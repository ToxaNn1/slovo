import type {
  CurrentGame,
  GivenAnswer,
  QuickQuestionAnswer,
  QuickQuestionRound as AskedRound,
  Round,
  RoundAnswer,
} from '@slovo/core';
import { answerBanner, answerOutcome, askedOutcome, sentences } from '@slovo/core';
import type { MascotState } from '@slovo/contracts';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import {
  type LayoutChangeEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmationDialog } from '../primitives/ConfirmationDialog';
import { fill, useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useTapHold } from '../primitives/useTapHold';
import {
  entryCardFrame,
  motion,
  quickQuestionCard,
  roundBanner,
  roundMascotWidth,
  roundShort,
  space,
  swipeStampLayout,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { AnswerBanner, BannerRoom, bannerFoot, GivingBannerRoom, RoundLabel } from './AnswerBanner';
import { useShortRound } from './round-short';
import { AnswerSheet, cardLine } from './AnswerSheet';
import { ChipsRound } from './ChipsRound';
import { GameCountdown } from './GameCountdown';
import { GameHeader } from './GameHeader';
import { PairsRound } from './PairsRound';
import { PagerScrollView } from '../primitives/VerticalPager';
import { useOverCardFrameRef } from '../primitives/UndoToast';
import { AnswerOptions, PickRound } from './PickRound';
import { RoundCard, RoundKicker } from './RoundCard';
import { RoundLookContext } from './round-look';
import { askedAs, cardOf, RoundHead, type CardText } from './RoundPrompt';
import { TypedRound } from './TypedRound';
import { useOutcomeFeedback } from './useGameFeedback';
import { VowelRound } from './VowelRound';

/**
 * A Round of the Game in play (`game-round-dark`): the header with the ✕, the
 * prompt under its label, the four options and, once answered, the sheet,
 * or the banner when the Core says the answered Round moves on by itself
 * (never after a pair of a pairs grid).
 * It plays the pick form, the vowel form, whose Word stands in the card
 * with each vowel a button, and the pairs form, whose grid stands under the
 * mode's label in place of the card and the options, the chips form, whose
 * chips, a Word's letters or an expression's words, stand under the card in
 * place of the options, and the typed form,
 * whose field stands under the card in place of the options, with the
 * Word's blanks and «Відкрити літеру» in a Round that shows blanks. A
 * Synonym Row's Round asks «Що є синонімом до „{dominant}“?» and a Tip's its
 * own question, each under its kind's label rather than the mode's.
 * The ✕ asks first, with the SLOVO confirmation dialog, as «Очистити Історію?»
 * does; «Грати далі» leaves the Round as it was.
 * The question stands on the background with no card, its label
 * without the Round's number and none in the modes the board
 * heads in ink, the options at the bottom; the Mascot, when given, stands
 * beside the question, waiting, glad, wincing or sad at the last Life lost.
 * In a mode with a countdown, it stands in the Round's room, 3, 2, 1, under
 * the header with its ✕, before the first Round shows; in a mode where a
 * mistake costs time, the time it took, «−3 с», stands by the timer while
 * its answer shows.
 */
export function GameRound({
  game,
  label,
  onAnswer,
  onNext,
  onLeave,
  onExitAsked,
  onOpenLetter,
  title,
  timeLeft,
  countdownLeft,
  mascot,
  onWaitFor = noWait,
}: {
  game: CurrentGame;
  /** The Game Mode's title, which the Round's header shows in caps. */
  title: string;
  /** The label over the prompt, the Game Mode's, for a Round about a Word, an idiom or a Correction. */
  label: string;
  onAnswer: (given: GivenAnswer) => void;
  onNext: () => void;
  /** Leaves the Game, once the reader has confirmed it. */
  onLeave: () => void;
  /** Says when «Вийти з гри?» starts and stops asking, so a timed Game's clock stops meanwhile (QA 10.12). */
  onExitAsked?: ((asking: boolean) => void) | undefined;
  /** «Відкрити літеру» in a typed Round with blanks. */
  onOpenLetter: () => void;
  /** The play time left now in a timed Game, as the screen ticks it; the Game's own when none. */
  timeLeft?: number | undefined;
  /** The countdown left now before the Game's first Round, as the screen ticks it; the Game's own when none. */
  countdownLeft?: number | undefined;
  /** Draws the Mascot beside the question in a state at a width (`gameRoundMascot`); no Mascot if none. */
  mascot?: ((look: { state: MascotState; width: number }) => ReactNode) | undefined;
  /** Hands the Game what the banner waits for besides its delay: VoiceOver reading it. */
  onWaitFor?: (done: Promise<unknown>) => void;
}) {
  const { strings } = useEdition();
  const mascotShown = useMascotShown();
  const { round } = game;
  const { answer } = round;
  // The Core states the outcome of the answer judged last; the sound and the haptics are the adapter's.
  useOutcomeFeedback(answerOutcome(game));

  const [asking, setAskingState] = useState(false);
  const setAsking = (now: boolean) => {
    setAskingState(now);
    onExitAsked?.(now);
  };
  // The countdown before the first Round, in a mode with one: no Round shows until it ends.
  const counting = game.status === 'playing' ? game.countdown : undefined;
  // The options of a new Round take no tap while they rise in, so a fast tap meant for the Round
  // before, its «Далі» or the countdown never answers this one (app pass 06.12).
  const holdOptions = useTapHold(
    motion.cascade.duration,
    counting === undefined ? round.number : 'countdown',
  );
  const answerRound = (given: GivenAnswer) => {
    if (given.form === 'pick') {
      holdOptions(() => {
        onAnswer(given);
      });
    } else onAnswer(given);
  };
  // The answer banner's tallest height, and the Round it answered last with its own height there. A Game with the banner keeps its room
  // under every Round from the Round's start, so an answer moves nothing (owner 07.12): only the
  // room's change to this banner's own height, small, slides.
  // How tall the Round's scroll is, and where its question starts in it: a Round taller than the
  // screen rises over the banner no further than its question's top (app pass 06.12, iPhone SE).
  const [viewport, setViewport] = useState(0);
  const short = useShortRound();
  const insets = useSafeAreaInsets();
  // The banner's height before the Game has measured one: a one-line answer's.
  const bannerGuess = roundBanner.room + bannerFoot(insets.bottom, short);
  const [banner, setBanner] = useState<{ round: number; height: number; own: number }>();
  // The Core says whether the banner shows over the answered Round or is still ahead of it: every form
  // but pairs answers with it when the Game moves on by itself, as it does in the app, a timed Game too:
  // its room keeps a fitted Round's options clear of «Мимо» (owner pass 08.12, iPhone SE).
  const bannerAt = answerBanner(game);
  // A right answer shows no banner, so nothing in the Round moves for one (owner 26.12).
  const bannerShown =
    bannerAt.at === 'shown' && game.status === 'answered' && game.answered.kind === 'wrong';
  const bannerAhead = bannerAt.at !== 'none';
  // The banner over the answered Round, and the last one shown, kept as the next Round starts under
  // it until it has slid away (owner 27.12).
  const bannerNow =
    game.status === 'answered' && bannerAt.at === 'shown'
      ? {
          round: round.number,
          answered: game.answered,
          answerInOptions: round.form === 'pick',
          praise: game.played.filter(({ right }) => right).length - 1,
          onNext: bannerAt.movesOn === 'on-next',
        }
      : undefined;
  const [lastBanner, setLastBanner] = useState(bannerNow);
  if (bannerNow !== undefined && lastBanner?.round !== bannerNow.round) setLastBanner(bannerNow);
  const bannerDrawn = bannerNow ?? lastBanner;
  const timed = game.time !== undefined;
  // A timed pick Round fits the screen: its question scrolls in itself over options always in sight (app pass 07.12, A-19).
  const fitted = timed && round.form === 'pick' && viewport > 0;
  const bannerRoom = bannerAhead ? (banner?.height ?? bannerGuess) : undefined;
  // The Round rises over this banner once it has its own height, so it never rises and drops back.
  const bannerMeasured = bannerShown && banner?.round === round.number;
  const contentHeight = useRef(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const [questionTop, setQuestionTop] = useState<number>();
  const [labelFoot, setLabelFoot] = useState<number>();
  // Where the right option's foot is in the Round it answered.
  const [rightFoot, setRightFoot] = useState<{ round: number; foot: number }>();
  // The Round whose label went out of sight as it rose over its banner.
  const [labelGoneIn, setLabelGoneIn] = useState<number>();
  const roundPadding = short ? roundShort.padding : space[6];
  const exit = strings.game.exit;
  const {
    head = 'label',
    questionFace = 'byLength',
    optionFace = 'byLength',
    card: cardLook,
  } = game.presentation;
  const asked = askedAs(round, label, strings.game.round);
  const card = cardOf(cardLook, round, asked.prompt, strings.game.round.prompts);
  const look = {
    onGround: true,
    optionStamp: true,
    questionFace,
    optionFace,
    inkHeaded: head === 'ink',
    mascot: mascotShown
      ? mascot?.({ state: mascotState(answer, game.lives), width: roundMascotWidth })
      : undefined,
    // The header has no title: the mode and the Round head the question (board «slogo game last»).
    questionScrolls: fitted ? { round: round.number, answered: bannerShown } : undefined,
    kicker:
      game.roundLimit === undefined
        ? title
        : fill(strings.game.round.header, {
            mode: title,
            n: String(round.number),
            total: String(game.roundLimit),
          }),
  };
  // A vowel Round draws the kicker in its own layout.
  const kickerPinned = round.form !== 'vowel';
  // An ink-headed mode heads its body alone.
  const labelShown = !look.inkHeaded;
  // A Round too tall for the screen shows its options over the banner, scrolled to its foot. Its label
  // gives up its place when they need it, whole and never cut in half; its question stays in sight,
  // unless the right option would stay under the banner: that one is always seen (owner 24.12).
  const labelGap = short ? roundShort.gap : space[5];
  const riseTop = labelShown && labelFoot !== undefined ? labelFoot + labelGap : questionTop;
  // Rises as far as the content reaches now: the banner's room grows for a while, and iOS stops a
  // scroll past the content's end, so each new height of the content asks again (iPhone SE).
  // A place it already rises to is not asked again, so a slide under way never starts over.
  const reduceMotion = useReduceMotion();
  const risenTo = useRef<{ round: number; y: number }>(undefined);
  const rise = () => {
    if (!bannerMeasured) return;
    const end = Math.max(0, contentHeight.current - viewport);
    const overBanner =
      rightFoot?.round === round.number ? rightFoot.foot - (viewport - banner.own) : 0;
    const y = Math.min(end, Math.max(riseTop ?? end, overBanner));
    if (labelShown && questionTop !== undefined && y > questionTop) setLabelGoneIn(round.number);
    if (risenTo.current?.round === round.number && risenTo.current.y === y) return;
    risenTo.current = { round: round.number, y };
    scroll.current?.scrollTo({ y, animated: !reduceMotion });
  };
  const riseNow = useEffectEvent(rise);
  useEffect(() => {
    riseNow();
  }, [bannerMeasured, viewport, riseTop, rightFoot, banner?.own]);

  // A new Round starts at its top, whatever the Round before scrolled to (app pass 07.12, A-13).
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [round.number]);

  return (
    <View testID="game-round" style={styles.screen}>
      <GameHeader
        roundsPassed={game.roundsPassed}
        missed={new Set(game.played.filter(({ right }) => !right).map(({ number }) => number))}
        roundLimit={game.roundLimit}
        lives={game.lives}
        livesAtStart={game.livesAtStart}
        lifeLostAfter={round.lifeLostAfter}
        time={
          game.time === undefined || game.timeLimit === undefined
            ? undefined
            : {
                left: timeLeft ?? game.time.left,
                limit: game.timeLimit,
                running: game.time.endsAt !== undefined,
                lost:
                  game.status === 'answered' &&
                  game.answered.kind === 'wrong' &&
                  game.answered.timeLost !== undefined
                    ? { ms: game.answered.timeLost, round: round.number }
                    : undefined,
              }
        }
        onExit={() => {
          setAsking(true);
        }}
      />
      {/* The countdown stands in the Round's room; its ✕ leaves as in a Round. */}
      {counting !== undefined ? (
        <GameCountdown
          testID="game-countdown"
          remainingMs={countdownLeft ?? counting.left}
          spoken={(seconds) => fill(strings.game.round.countdown, { seconds: String(seconds) })}
        />
      ) : (
        /* The answer banner's tap anywhere covers the body alone, never the ✕ over it (app pass 06.12). */
        <View testID="game-round-body" style={styles.screen}>
          {/* The mode and the Round stand still over the scroll, so no answer moves them out of sight (app pass 07.12, A-13). */}
          {kickerPinned && (
            <View style={[styles.kickerBar, short && styles.shortKickerBar]}>
              <RoundKicker kicker={look.kicker} />
            </View>
          )}
          <ScrollView
            ref={scroll}
            testID="game-round-scroll"
            onLayout={({ nativeEvent }) => {
              setViewport(nativeEvent.layout.height);
            }}
            onContentSizeChange={(_, height) => {
              contentHeight.current = height;
              rise();
            }}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            // A typed Round's «Перевірити» checks at the first tap, the keyboard still up (app pass 07.12, B-12).
            keyboardShouldPersistTaps="handled"
            scrollEnabled={!fitted}
            contentContainerStyle={[
              styles.round,
              round.form !== 'pick' && styles.roundWithoutOptions,
              short && styles.shortRound,
              short && round.form !== 'pick' && styles.shortRoundWithoutOptions,
              kickerPinned && (short ? styles.shortUnderKicker : styles.underKicker),
              fitted && { height: viewport },
            ]}
          >
            {/* The question of a pick Round stands in the middle of the room over its options (owner 06.12). */}
            {round.form === 'pick' && (
              <View testID="game-room-over" style={[styles.room, short && styles.shortRoom]} />
            )}
            {/* Where the question's label starts: a Round that rises past it hides it. */}
            <View
              testID="game-question-top"
              onLayout={({ nativeEvent }) => {
                setQuestionTop(nativeEvent.layout.y);
              }}
              style={[styles.questionTop, short && styles.shortQuestionTop]}
            />
            {labelShown && (
              <RoundLabel
                gone={bannerMeasured && labelGoneIn === round.number}
                onFoot={setLabelFoot}
              >
                <RoundHead
                  label={round.form === 'pairs' ? strings.game.round.pairsHint : asked.label}
                  heading={round.form === 'vowel' || round.form === 'pairs'}
                  testID={round.form === 'pairs' ? 'game-prompt' : undefined}
                />
              </RoundLabel>
            )}
            <RoundLookContext.Provider value={look}>
              <FormRound
                round={round}
                label={asked.label}
                card={card}
                onAnswer={answerRound}
                onOpenLetter={onOpenLetter}
                onRightFoot={(foot) => {
                  setRightFoot({ round: round.number, foot });
                }}
              />
            </RoundLookContext.Provider>
            {/* The Round's own padding at its foot already keeps the options off the banner's top. */}
            {bannerRoom !== undefined &&
              (timed && round.form === 'pick' ? (
                <GivingBannerRoom
                  key={round.number}
                  height={Math.max(0, bannerRoom - roundPadding)}
                  shown={bannerShown}
                />
              ) : (
                <BannerRoom height={Math.max(0, bannerRoom - roundPadding)} />
              ))}
          </ScrollView>
          {bannerDrawn !== undefined && (
            <AnswerBanner
              key={bannerDrawn.round}
              answered={bannerDrawn.answered}
              answerInOptions={bannerDrawn.answerInOptions}
              praise={bannerDrawn.praise}
              onWaitFor={onWaitFor}
              onNext={bannerDrawn.onNext ? onNext : undefined}
              onTap={onNext}
              leaving={bannerNow === undefined}
              onGone={() => {
                setLastBanner(undefined);
              }}
              onHeight={(height) => {
                // The room never shrinks in a Game: a shorter banner leaves the next
                // taller one its room, so it moves nothing (app pass 07.12, A-13).
                setBanner((last) => ({
                  round: round.number,
                  height: Math.max(height, last?.height ?? bannerGuess),
                  own: height,
                }));
              }}
            />
          )}
          {bannerNow === undefined && (
            <AnswerSheet
              answer={answer}
              line={
                answer === undefined ? undefined : cardLine(answer.sheet, game.played.at(-1)?.entry)
              }
              onNext={onNext}
            />
          )}
        </View>
      )}
      <ConfirmationDialog
        visible={asking}
        title={exit.title}
        message={exit.message}
        destructiveLabel={exit.confirm}
        cancelLabel={exit.cancel}
        onDestructive={() => {
          setAsking(false);
          onLeave();
        }}
        onCancel={() => {
          setAsking(false);
        }}
        testID="game-exit-dialog"
      />
    </View>
  );
}

/** Waits for nothing besides the banner's delay. */
function noWait(): void {
  // Nothing to wait for.
}

/**
 * The Mascot's state beside the question: waiting while the
 * reader thinks, glad at a right answer, wincing at a wrong one, sad at the
 * wrong one that took the last Life.
 */
function mascotState(answer: RoundAnswer | undefined, lives: number | undefined): MascotState {
  if (answer === undefined) return 'waits';
  if (answer.right) return 'happy';
  return lives === 0 ? 'sad' : 'cringes';
}

/**
 * The part of a Round its Answer Form draws under the Round's head: the card
 * and the options, the vowel buttons in the card, the pairs grid, the chips
 * or the typed field under the card.
 */
function FormRound({
  round,
  label,
  card,
  onAnswer,
  onOpenLetter,
  onRightFoot,
}: {
  round: Round;
  label: string;
  card: CardText;
  onAnswer: (given: GivenAnswer) => void;
  onOpenLetter: () => void;
  onRightFoot: (foot: number) => void;
}) {
  const { prompt } = card;
  switch (round.form) {
    case 'pick':
      return (
        <PickRound
          round={round}
          label={label}
          {...card}
          onAnswer={onAnswer}
          onRightFoot={onRightFoot}
        />
      );
    case 'vowel':
      return <VowelRound round={round} label={label} prompt={prompt} onAnswer={onAnswer} />;
    case 'pairs':
      return <PairsRound round={round} onAnswer={onAnswer} />;
    case 'chips':
      return <ChipsRound round={round} label={label} prompt={prompt} onAnswer={onAnswer} />;
    case 'typed':
      return (
        <TypedRound
          round={round}
          label={label}
          {...card}
          onAnswer={onAnswer}
          onOpenLetter={onOpenLetter}
        />
      );
  }
}

/**
 * A Quick Question in the Feed, one card as board f3 draws it: its label on
 * an ink tag, the prompt asked as the Game asks it (a Tip's question under the
 * Tip's label, the non-standard form the Tip replaces under it, «замість
 * «…»»), and the four options with their keys. VoiceOver reads the tag as
 * the card's heading, its label and then the title. Once
 * answered, the options show the right one and the one picked, and the
 * Game's sheet after an answer explains it, right or wrong, until «Далі»
 * closes it; the reader turns on to the next card.
 */
export function QuickQuestionRound({
  title,
  round,
  label,
  answer,
  onAnswer,
}: {
  title: string;
  /** The Round as the reader sees it before the pick, the right option kept out. */
  round: AskedRound;
  /** The Game Mode's label, over the prompt of a Round asked under the mode's label. */
  label: string;
  /** The pick as the Core judged it; none yet. */
  answer: QuickQuestionAnswer | undefined;
  onAnswer: (option: number) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const asked = askedAs(round, label, strings.game.round);
  const instead =
    round.nonStandardForm === undefined
      ? undefined
      : fill(strings.game.round.prompts.instead, { wrong: round.nonStandardForm });
  // Only the answer given now plays, not one kept from an earlier visit.
  useOutcomeFeedback(answer && askedOutcome(answer));
  // The sheet explains the answer picked on this card, not one kept from an earlier visit; a card
  // drawn again while the sheet is open shows the same answer, which VoiceOver does not hear again.
  const [picked, setPicked] = useState(false);
  const explained = picked ? answer : undefined;
  // A toast raised over the card spans it, just above the tab bar (owner, 09.12).
  const frameRef = useOverCardFrameRef();
  const fit = useQuickQuestionFit();
  return (
    <View
      testID="quick-question"
      style={[styles.quickQuestion, fit.stretched && styles.quickQuestionStretched]}
    >
      <View
        ref={frameRef}
        testID="quick-question-card"
        style={[
          styles.quickQuestionCard,
          { backgroundColor: colors.surface, borderColor: colors.line },
        ]}
      >
        {/* The card fills its page and a long question scrolls inside it, never the page (owner, 16.11). */}
        <PagerScrollView
          testID="quick-question-scroll"
          contentContainerStyle={styles.quickQuestionContent}
          onLayout={fit.onViewLayout}
          onContentSizeChange={fit.onContentSize}
        >
          <View
            testID="quick-question-tag"
            accessible
            accessibilityRole="header"
            // The tag's visible label first, so the name VoiceOver reads holds what it shows;
            // a label that is the title itself, the Word Meaning question's, is read once.
            accessibilityLabel={asked.label === title ? title : sentences([asked.label, title])}
            style={[styles.quickQuestionTag, { backgroundColor: colors.ink }]}
          >
            <Text
              {...roleTextSize('quickQuestionTag')}
              {...voice}
              style={[typeStyle('quickQuestionTag', tokens), { color: colors.background }]}
            >
              {asked.label}
            </Text>
          </View>
          <RoundCard
            label={asked.label}
            prompt={asked.prompt}
            highlight={round.highlight}
            gap={round.gap}
            definition={round.definition}
            quickQuestion={{ instead }}
          />
          {/* The options stand at the card's foot; a question too long for that pushes them down (owner 06.12). */}
          <View
            testID="quick-question-room"
            style={styles.quickQuestionRoom}
            onLayout={fit.onRoomLayout}
          />
          <AnswerOptions
            options={round.options}
            answer={answer}
            inQuickQuestion
            onPick={(option) => {
              setPicked(true);
              onAnswer(option);
            }}
          />
        </PagerScrollView>
      </View>
      <AnswerSheet
        answer={explained}
        line={explained === undefined ? undefined : cardLine(explained.sheet, explained.entry)}
        onNext={() => {
          setPicked(false);
        }}
      />
    </View>
  );
}

/** The room a Quick Question's card leaves under it at the Word card's height. */
const QUICK_QUESTION_ROOM = swipeStampLayout.room + entryCardFrame.shadow;

/**
 * Whether a Quick Question's card stretches down over the room it leaves under
 * it: only when its question and options would not fit the Word card's height,
 * so a short one keeps the Feed's card height and a long one scrolls only once
 * the full height is not enough (owner 09.12). By what the content needs, the
 * room over the options left out, so the card never swings between the two.
 */
function useQuickQuestionFit() {
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [room, setRoom] = useState(0);
  const [stretched, setStretched] = useState(false);
  const needed = content - room;
  const normal = view - (stretched ? QUICK_QUESTION_ROOM : 0);
  const shouldStretch = view > 0 && content > 0 && needed > normal + 0.5;
  if (view > 0 && content > 0 && shouldStretch !== stretched) setStretched(shouldStretch);
  return {
    stretched,
    onViewLayout: (event: LayoutChangeEvent) => {
      setView(event.nativeEvent.layout.height);
    },
    onContentSize: (_width: number, height: number) => {
      setContent(height);
    },
    onRoomLayout: (event: LayoutChangeEvent) => {
      setRoom(event.nativeEvent.layout.height);
    },
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Half the room the question of a pick Round leaves, over it; the other half under it.
  room: { flexGrow: 1, marginTop: -space[5] },
  // The Round fills the screen, so its options sit at the bottom.
  round: { flexGrow: 1, gap: space[5], padding: space[6] },
  // The Feed's page frames the Quick Question's card as it does a Word card (owner 16.11).
  // Ends where a framed Word card's face ends: over the room it leaves for the swipe stamp
  // and its offset shadow, so both cards in the Feed are the same height (owner 21.11).
  quickQuestion: { flex: 1, paddingBottom: QUICK_QUESTION_ROOM },
  // A question and options too long for that take the room under the card too (owner 09.12).
  quickQuestionStretched: { paddingBottom: 0 },
  quickQuestionCard: {
    flex: 1,
    borderRadius: quickQuestionCard.radius,
    borderWidth: 1,
    overflow: 'hidden',
  },
  quickQuestionContent: {
    flexGrow: 1,
    gap: quickQuestionCard.gap,
    paddingVertical: quickQuestionCard.paddingVertical,
    paddingHorizontal: quickQuestionCard.paddingHorizontal,
  },
  // The room left over the options, without the gap it adds of its own.
  quickQuestionRoom: { flexGrow: 1, marginTop: -quickQuestionCard.gap },
  quickQuestionTag: {
    alignSelf: 'flex-start',
    paddingVertical: quickQuestionCard.tag.paddingVertical,
    paddingHorizontal: quickQuestionCard.tag.paddingHorizontal,
    transform: [{ skewX: quickQuestionCard.tag.skew }],
  },
  // A Round of a form without options keeps one gap more under its content than a pick Round.
  roundWithoutOptions: { paddingBottom: space[6] + space[5] },
  // A short window (iPhone SE): a tighter Round, so the question, the options and «МИМО» show together.
  shortRound: { padding: roundShort.padding, gap: roundShort.gap },
  shortRoom: { marginTop: -roundShort.gap },
  shortRoundWithoutOptions: { paddingBottom: roundShort.padding + roundShort.gap },
  // The pinned kicker takes the Round's padding over and beside it; the scroll under it starts a gap lower.
  kickerBar: { paddingTop: space[6], paddingHorizontal: space[6] },
  shortKickerBar: { paddingTop: roundShort.padding, paddingHorizontal: roundShort.padding },
  underKicker: { paddingTop: space[5] },
  shortUnderKicker: { paddingTop: roundShort.gap },
  // A mark of no height, which adds the gap after it: it takes back that gap.
  questionTop: { marginBottom: -space[5] },
  shortQuestionTop: { marginBottom: -roundShort.gap },
});
