'use no memo';
// Reanimated code: the React Compiler skips this module.

import {
  STRESS_MARK,
  stressLabel,
  withoutStress,
  type KnowledgeMark,
  type WordCardModel,
} from '@slovo/core';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { capitalised } from '../entries/capitalised';
import { WordHeadline } from '../entries/EntryCardHead';
import { SwipeMarks } from '../entries/SwipeMarks';
import { ExampleText, WordDefinition } from '../entries/WordCard';
import { FeedPage } from '../primitives/FeedPage';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useLemmaSize, useWordTextSizes } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { entryCardFrame, resultLayout, roleTextSize, space, typeStyle, wedges } from '../tokens';
import { GameHeader } from './GameHeader';
import { ResultButtons, ResultNumber, ResultPanel } from './ResultPanel';
import { useShortRound } from './round-short';

/** How long the card takes to turn to its meaning, or to fade to it under Reduce Motion. */
const FLIP_MS = 450;
const FADE_MS = 200;

/** A page turn the swipe flies the card off for; the screen deals the next card itself. */
const flyOff = () => {
  'worklet';
};
const noTurn = () => undefined;

/**
 * One card of Flashcards with its header: the ✕, a segment per card and
 * «Картки · 4/15», no Lives. The front, in the Feed card's look, shows the
 * Lemma with its Stress over the red slanted rule and «Торкнись, щоб
 * побачити значення»; a tap turns it in 3D (a fade under Reduce Motion) to
 * its back: the Word's headline with its Pronunciation button, its
 * Definition and first Example, scrolling inside the card when long. Only the
 * back takes the Feed's side swipe, its stamps and haptics: right «Знаю»,
 * left «Не знаю», with no undo toast; the hint line under it says so.
 * VoiceOver flips the front by its action and answers the back by the two
 * marks' actions on its Lemma.
 */
export function FlashcardsPlay({
  card,
  turn,
  at,
  total,
  flipped,
  mark,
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
  /** The mark a swipe just gave the card, whose stamp shows as it flies off. */
  mark: KnowledgeMark | undefined;
  onFlip: () => void;
  onAnswer: (mark: KnowledgeMark) => void;
  onExit: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const texts = strings.game.flashcards;
  const progress = { at: String(at + 1), total: String(total) };
  const swipe = useMemo(() => ({ mark, onMark: onAnswer }), [mark, onAnswer]);
  const page = useMemo(() => ({ turnToNext: noTurn, turnToNextOnUI: flyOff }), []);
  return (
    <View style={styles.play}>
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
        <FeedPage key={turn} page={page}>
          <SwipeMarks swipe={swipe} concealed={!flipped} correction={false} fill>
            <FlipCard card={card} flipped={flipped} onFlip={onFlip} />
          </SwipeMarks>
        </FeedPage>
      </View>
      <View
        testID="flashcards-hint"
        style={[styles.hint, !flipped && styles.hidden]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text
          {...roleTextSize('hint')}
          style={[typeStyle('hint', tokens), { color: colors.muted }]}
        >
          {texts.hint.unknown}
        </Text>
        <Text
          {...roleTextSize('hint')}
          style={[typeStyle('hint', tokens), { color: colors.muted }]}
        >
          {texts.hint.known}
        </Text>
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
      duration: reduceMotion ? FADE_MS : FLIP_MS,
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

/** The Feed card's frame: the surface, the ink outline and the red offset shadow. */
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
              offsetX: entryCardFrame.shadow,
              offsetY: entryCardFrame.shadow,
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

/** The front: the Lemma with its Stress in the middle over the red rule, and the tap to flip. */
function Front({ card, onFlip }: { card: WordCardModel; onFlip: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const lemmaSize = useLemmaSize();
  const texts = strings.game.flashcards;
  return (
    <Pressable
      testID="flashcards-front"
      accessibilityRole="button"
      accessibilityLabel={stressLabel(strings.wordCard, card.lemma, card.stressedVowels)}
      accessibilityHint={texts.flipHint}
      accessibilityActions={[{ name: 'activate' }, { name: 'flip', label: texts.flipAction }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'activate' || nativeEvent.actionName === 'flip') onFlip();
      }}
      {...voice}
      onPress={onFlip}
      style={styles.fill}
    >
      <Frame testID="flashcards-front-card">
        <View style={styles.front}>
          <View style={styles.frontWord}>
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
            width={entryCardFrame.rule.width}
            height={entryCardFrame.rule.height}
          />
          <Text
            {...roleTextSize('hint')}
            style={[typeStyle('hint', tokens), styles.centred, { color: colors.muted }]}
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
  const lemmaSize = useLemmaSize();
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
 * The end of Flashcards: «ФІНІШ» on the red panel, the tiles «Знаю N» and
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
                    typeStyle('rowLabel', tokens),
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
  progress: { paddingHorizontal: space[5], paddingTop: space[1] },
  place: { flex: 1, paddingHorizontal: space[4], paddingTop: space[4] },
  faces: { flexGrow: 1 },
  fill: { flex: 1 },
  frame: {
    flex: 1,
    borderWidth: entryCardFrame.outline,
    borderRadius: entryCardFrame.radius,
    overflow: 'hidden',
  },
  front: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: entryCardFrame.gap,
    paddingHorizontal: entryCardFrame.padding.side,
    paddingVertical: entryCardFrame.padding.top,
  },
  // The full width: a view that hugs the Lemma narrows as it shrinks, and shrinks it again.
  frontWord: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
  back: {
    gap: entryCardFrame.gap,
    paddingTop: entryCardFrame.padding.top,
    paddingHorizontal: entryCardFrame.padding.side,
    paddingBottom: entryCardFrame.padding.bottom,
  },
  hint: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space[6],
    paddingTop: space[3],
    paddingBottom: space[6],
  },
  hidden: { opacity: 0 },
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
