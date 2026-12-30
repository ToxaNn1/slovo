'use no memo';
// Reanimated code: the React Compiler skips this module.

import {
  STRESS_MARK,
  stressLabel,
  withoutStress,
  type KnowledgeMark,
  type WordCardModel,
} from '@slovo/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { capitalised } from '../entries/capitalised';
import { WordHeadline } from '../entries/EntryCardHead';
import { ExampleText, WordDefinition } from '../entries/WordCard';
import { useFeedPage } from '../primitives/FeedPage';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useWordTextSizes } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  paddedTypeStyle,
  flashcard,
  motion,
  resultLayout,
  roleTextSize,
  space,
  typeStyle,
  wedges,
} from '../tokens';
import { FlashcardsAnswers } from './FlashcardsAnswers';
import { FlashcardSwipe, type FlashcardSwipeHandle } from './FlashcardSwipe';
import { GameHeader } from './GameHeader';
import { ResultButtons, ResultNumber, ResultPanel } from './ResultPanel';
import { useShortRound } from './round-short';

/**
 * One card of Flashcards with its header: the ✕, a segment per card and
 * «Картки · 4/15», no Lives. The front, in the Feed card's look, shows the
 * Lemma with its Stress over the red slanted rule and «Торкнись, щоб
 * перевернути»; a tap turns it in 3D (a fade under Reduce Motion) to its back:
 * the Word's headline with its Pronunciation button, its Definition and first
 * Example, scrolling inside the card when long. A card is answered by a side
 * swipe or by the two slanted buttons under it, right «Знаю», left «Не знаю»,
 * with no undo toast. «Знаю» answers on either side; «Не знаю» on the front
 * turns the card to its meaning first (owner 28.12). While a side turns or the
 * next card comes in the buttons take no tap, so a double one answers nothing
 * more, and a deal takes no touch as it comes up, so the second tap of a double one
 * on the guide's «Почати» marks or flips nothing. VoiceOver flips the front by its action and answers by the buttons or
 * by the marks' actions on the Lemma. A
 * button keeps VoiceOver's focus, so what it brought, the meaning or the next
 * card, is said over it.
 */
export function FlashcardsPlay({
  card,
  turn,
  at,
  total,
  flipped,
  onFlip,
  onAnswer,
  onExit,
}: {
  card: WordCardModel;
  /** Another number for every card dealt, so each comes in at rest on its front. */
  turn: number;
  /** The card on show, from 0. */
  at: number;
  total: number;
  flipped: boolean;
  onFlip: () => void;
  onAnswer: (mark: KnowledgeMark) => void;
  onExit: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const texts = strings.game.flashcards;
  const progress = { at: String(at + 1), total: String(total) };
  const insets = useSafeAreaInsets();
  const lean = useSharedValue(0);
  const shown = useRef<FlashcardSwipeHandle>(null);
  const { foot, overIndicator } = flashcard.answers;
  const { side } = useShortRound() ? flashcard.short : flashcard.regular;
  const reduceMotion = useReduceMotion();
  // Closed to the touch itself, as a swipe or an answer let halfway would leave its card aside.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const opening = setTimeout(() => {
      setOpen(true);
    }, motion.tapHold.duration);
    return () => {
      clearTimeout(opening);
    };
  }, []);
  /** The side on show, and whether it has come to rest, so a button may act on it. */
  const face = useRef({ turn, flipped, rested: true });
  useEffect(() => {
    const { current } = face;
    if (current.rested && current.turn === turn && current.flipped === flipped) return;
    face.current = { turn, flipped, rested: false };
    const atRest = setTimeout(
      () => {
        face.current.rested = true;
      },
      reduceMotion ? flashcard.fadeMs : flashcard.flipMs,
    );
    return () => {
      clearTimeout(atRest);
    };
  }, [turn, flipped, reduceMotion]);
  /** «Не знаю» on the front: its button keeps VoiceOver's focus, so the meaning is said over it. */
  const turnOver = () => {
    onFlip();
    AccessibilityInfo.announceForAccessibilityWithOptions(card.primaryDefinition, { queue: true });
  };
  const cardLabel = `${fill(texts.progressLabel, progress)}. ${stressLabel(strings.wordCard, card.lemma, card.stressedVowels)}`;
  const saidTurn = useRef(turn);
  useEffect(() => {
    if (saidTurn.current === turn) return;
    saidTurn.current = turn;
    AccessibilityInfo.announceForAccessibilityWithOptions(cardLabel, { queue: true });
  }, [cardLabel, turn]);
  return (
    // The header brings its own side of `space[4]`; the rest of the board's side is around them all.
    <View
      pointerEvents={open ? 'auto' : 'none'}
      style={[styles.play, { paddingHorizontal: side - space[4] }]}
    >
      <GameHeader
        roundsPassed={at}
        missed={NO_MISSES}
        roundLimit={total}
        lives={undefined}
        livesAtStart={undefined}
        lifeLostAfter={0}
        time={undefined}
        onExit={onExit}
      />
      <Text
        testID="flashcards-progress"
        {...roleTextSize('eyebrow')}
        {...voice}
        accessibilityLabel={fill(texts.progressLabel, progress)}
        style={[typeStyle('eyebrow', tokens), styles.progress, { color: colors.muted }]}
      >
        {fill(texts.progress, progress)}
      </Text>
      <View style={styles.place}>
        <FlashcardSwipe
          key={turn}
          ref={shown}
          lean={lean}
          flipped={flipped}
          fadesIn={turn > 0}
          onTurn={turnOver}
          onAnswer={onAnswer}
        >
          <FlipCard card={card} flipped={flipped} onFlip={onFlip} />
        </FlashcardSwipe>
      </View>
      <View
        style={[styles.answers, { paddingBottom: Math.max(foot, insets.bottom + overIndicator) }]}
      >
        <FlashcardsAnswers
          lean={lean}
          unknownHint={flipped ? undefined : texts.flipHint}
          onAnswer={(mark) => {
            if (face.current.rested) shown.current?.answer(mark);
          }}
        />
      </View>
    </View>
  );
}

const NO_MISSES: ReadonlySet<number> = new Set();

/** The card's two faces, turned in 3D from the front to the back, or faded under Reduce Motion. */
function FlipCard({
  card,
  flipped,
  onFlip,
}: {
  card: WordCardModel;
  flipped: boolean;
  onFlip: () => void;
}) {
  const reduceMotion = useReduceMotion();
  const turn = useSharedValue(flipped ? 1 : 0);
  useEffect(() => {
    turn.value = withTiming(flipped ? 1 : 0, {
      duration: reduceMotion ? flashcard.fadeMs : flashcard.flipMs,
      reduceMotion: ReduceMotion.Never,
    });
  }, [flipped, reduceMotion, turn]);
  const front = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - turn.value }
      : {
          transform: [
            { perspective: 1200 },
            { rotateY: `${String(interpolate(turn.value, [0, 1], [0, 180]))}deg` },
          ],
          opacity: turn.value < 0.5 ? 1 : 0,
        },
  );
  const back = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: turn.value }
      : {
          transform: [
            { perspective: 1200 },
            { rotateY: `${String(interpolate(turn.value, [0, 1], [180, 360]))}deg` },
          ],
          opacity: turn.value < 0.5 ? 0 : 1,
        },
  );
  return (
    <View style={styles.faces}>
      <Animated.View
        style={[StyleSheet.absoluteFill, front]}
        pointerEvents={flipped ? 'none' : 'auto'}
        accessibilityElementsHidden={flipped}
        importantForAccessibility={flipped ? 'no-hide-descendants' : 'auto'}
      >
        <Front card={card} onFlip={onFlip} />
      </Animated.View>
      <Animated.View
        style={[StyleSheet.absoluteFill, back]}
        pointerEvents={flipped ? 'auto' : 'none'}
        accessibilityElementsHidden={!flipped}
        importantForAccessibility={flipped ? 'auto' : 'no-hide-descendants'}
      >
        {flipped ? <Back card={card} /> : null}
      </Animated.View>
    </View>
  );
}

/** The card's frame: the surface, the ink outline and the red offset shadow. */
function Frame({ children, testID }: { children: ReactNode; testID: string }) {
  const { colors } = useTokens();
  return (
    <View
      testID={testID}
      style={[
        styles.frame,
        {
          borderColor: colors.ink,
          backgroundColor: colors.surface,
          boxShadow: [
            {
              offsetX: flashcard.shadow,
              offsetY: flashcard.shadow,
              blurRadius: 0,
              color: colors.accent,
            },
          ],
        },
      ]}
    >
      {children}
    </View>
  );
}

/**
 * The Lemma's size on a side of the card: the board's, scaled with the reader's
 * own text size. The board draws a short window apart, so the compact layout's
 * step is left out.
 */
function useCardLemma(side: 'front' | 'back') {
  const { fontSize, lineHeight } = useWordTextSizes().lemma;
  const share = (useShortRound() ? flashcard.short : flashcard.regular).lemma[side];
  return { fontSize: fontSize * share, lineHeight: lineHeight * share };
}

/** The front: the Lemma with its Stress in the middle over the red rule, the tap to flip and VoiceOver's «Знаю». */
function Front({ card, onFlip }: { card: WordCardModel; onFlip: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const lemmaSize = useCardLemma('front');
  const texts = strings.game.flashcards;
  const { turnActions } = useFeedPage();
  return (
    <Pressable
      testID="flashcards-front"
      accessibilityRole="button"
      accessibilityLabel={stressLabel(strings.wordCard, card.lemma, card.stressedVowels)}
      accessibilityHint={texts.flipHint}
      accessibilityActions={[
        { name: 'activate' },
        { name: 'flip', label: texts.flipAction },
        ...(turnActions.accessibilityActions ?? []),
      ]}
      onAccessibilityAction={(event) => {
        const { actionName } = event.nativeEvent;
        if (actionName === 'activate' || actionName === 'flip') onFlip();
        else turnActions.onAccessibilityAction?.(event);
      }}
      {...voice}
      onPress={onFlip}
      style={styles.fill}
    >
      <Frame testID="flashcards-front-card">
        <View style={styles.front}>
          <View style={styles.frontWord}>
            <View style={styles.frontLemma}>
              <WholeWordsText
                {...roleTextSize('heroWord')}
                text={capitalised(card.lemma, voice.accessibilityLanguage)}
                size={lemmaSize}
                typeRole="heroWord"
                testID="flashcards-lemma"
                falling={undefined}
                lines={2}
                stressed={{ mark: STRESS_MARK, style: { color: colors.accent } }}
                style={[typeStyle('heroWord', tokens), styles.centred, { color: colors.ink }]}
              />
            </View>
            <Wedge
              testID="flashcards-rule"
              points={wedges.slant}
              color={colors.accent}
              width={flashcard.rule.width}
              height={flashcard.rule.height}
            />
          </View>
          <Text
            {...roleTextSize('flashcardsFlip')}
            style={[
              typeStyle('flashcardsFlip', tokens),
              styles.centred,
              styles.frontHint,
              { color: colors.muted },
            ]}
          >
            {texts.flip}
          </Text>
        </View>
      </Frame>
    </Pressable>
  );
}

/** The back: the Word's headline with its Pronunciation button, the Definition and the first Example. */
function Back({ card }: { card: WordCardModel }) {
  const lemmaSize = useCardLemma('back');
  const sizes = useWordTextSizes();
  return (
    <Frame testID="flashcards-back-card">
      <ScrollView
        testID="flashcards-back"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.back}
      >
        <WordHeadline
          card={card}
          lemmaSize={lemmaSize}
          concealed={false}
          wordOfTheDay={false}
          tabbed={false}
        />
        <WordDefinition card={card} numbered={false} />
        {card.example === undefined ? null : (
          <ExampleText example={card.example} size={sizes.example} testID="flashcards-example" />
        )}
      </ScrollView>
    </Frame>
  );
}

/**
 * The end of Flashcards: «ФІНІШ» on the panel, the tiles «Знаю N» and
 * «Не знаю N», the unknown Lemmas under their title (the list scrolls), then
 * the way out and «Повторити ці N», absent when none was unknown. On a short
 * window (iPhone SE) with unknown Lemmas the panel is lower, so the first of
 * them show without a scroll.
 */
export function FlashcardsEnd({
  known,
  unknown,
  away,
  onAgain,
  mascot,
}: {
  known: number;
  /** The Lemmas answered «Не знаю», in the order they were. */
  unknown: readonly { readonly id: string; readonly lemma: string }[];
  /** «До ігор» or «До списку». */
  away: { readonly label: string; readonly onPress: () => void };
  onAgain: () => void;
  mascot: ReactNode;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count } = useEdition();
  const texts = strings.game.flashcards.end;
  const lowPanel = useShortRound() && unknown.length > 0;
  return (
    <View testID="flashcards-end" style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrolled}
      >
        <ResultPanel
          title={strings.game.finish.title.toLocaleUpperCase(voice.accessibilityLanguage)}
          line={undefined}
          mascot={mascot}
          {...(lowPanel && { minHeight: resultLayout.shortPanelHeight })}
        />
        <View style={styles.body}>
          <View style={styles.tiles}>
            <View style={styles.tile}>
              <ResultNumber
                testID="flashcards-known"
                label={texts.known}
                value={String(known)}
                spoken={`${texts.known}: ${String(known)}`}
              />
            </View>
            <View style={styles.tile}>
              <ResultNumber
                testID="flashcards-unknown"
                label={texts.unknown}
                value={String(unknown.length)}
                spoken={`${texts.unknown}: ${String(unknown.length)}`}
              />
            </View>
          </View>
          {unknown.length === 0 ? null : (
            <View>
              <Text
                {...roleTextSize('eyebrow')}
                {...voice}
                accessibilityRole="header"
                style={[typeStyle('eyebrow', tokens), styles.listTitle, { color: colors.muted }]}
              >
                {texts.unknownList}
              </Text>
              {unknown.map(({ id, lemma }) => (
                <Text
                  key={id}
                  testID={`flashcards-unknown-${id}`}
                  {...roleTextSize('rowLabel')}
                  {...voice}
                  style={[
                    paddedTypeStyle('rowLabel', tokens),
                    styles.row,
                    { color: colors.ink, borderTopColor: colors.line },
                  ]}
                >
                  {capitalised(withoutStress(lemma), voice.accessibilityLanguage)}
                </Text>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      <View style={styles.actions}>
        <ResultButtons
          away={{ testID: 'flashcards-away', ...away }}
          on={
            unknown.length === 0
              ? undefined
              : {
                  testID: 'flashcards-again',
                  label: count(texts.again, unknown.length),
                  onPress: onAgain,
                }
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  play: { flex: 1 },
  progress: { paddingHorizontal: space[4], paddingTop: space[3] },
  // The card's red shadow falls past its right and lower edges.
  place: {
    flex: 1,
    paddingLeft: space[4],
    paddingRight: space[4] + flashcard.shadow,
    paddingTop: space[3],
    paddingBottom: flashcard.shadow,
  },
  answers: { paddingHorizontal: space[4], paddingTop: flashcard.answers.top },
  faces: { flexGrow: 1 },
  fill: { flex: 1 },
  frame: {
    flex: 1,
    borderWidth: flashcard.outline,
    borderRadius: flashcard.radius,
    overflow: 'hidden',
  },
  front: { flex: 1, padding: flashcard.padding },
  frontWord: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: flashcard.gap,
  },
  // The full width: a view that hugs the Lemma narrows as it shrinks, and shrinks it again.
  frontLemma: { alignSelf: 'stretch' },
  frontHint: { paddingBottom: flashcard.hintBottom },
  centred: { textAlign: 'center' },
  back: { gap: flashcard.gap, padding: flashcard.padding },
  screen: { flex: 1 },
  scrolled: { flexGrow: 1, paddingBottom: space[5] },
  body: { paddingHorizontal: space[5], gap: space[5], paddingTop: space[4] },
  tiles: { flexDirection: 'row', gap: space[3] },
  tile: { flex: 1 },
  listTitle: { paddingBottom: space[2] },
  row: { paddingVertical: space[3], borderTopWidth: 1 },
  actions: {
    paddingHorizontal: space[5],
    paddingTop: space[3],
    paddingBottom: space[8] + space[2],
  },
});
