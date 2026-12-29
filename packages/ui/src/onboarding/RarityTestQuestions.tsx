import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import { RARITIES, type Rarity } from '@slovo/contracts';

import { fill, useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { rarityRangeLabel } from '../settings/rarity-range-label';
import { WholeWordsText } from '../primitives/WholeWordsText';
import {
  minTouchTarget,
  rarityTestLayout,
  roleSize,
  space,
  stressMarkRise,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { DigitText } from '../primitives/DigitText';
import { useHaptics } from '../providers/HapticsProvider';
import { AskedWord, Segments } from './RarityTestMotion';

/** A Word the Rarity Test asks about. */
export interface RarityTestQuestion {
  readonly rarity: Rarity;
  /** The Lemma with its Stress mark. */
  readonly lemma: string;
  /** What VoiceOver reads for the Lemma, which says where the Stress falls. */
  readonly accessibilityLabel: string;
}

/**
 * What the answers came to: the top of the Rarity Range they set, from the
 * lowest rarity, whether that changed the range, and how many of the Words
 * the reader knew.
 */
export interface RarityTestResult {
  readonly top: Rarity;
  readonly changed: boolean;
  readonly known: number;
  readonly total: number;
}

/** A screen of the Rarity Test, which its caller draws in its own frame. */
export interface RarityTestScreen {
  readonly testID: string;
  /** The screen's buttons, pinned under the content. */
  readonly footer: ReactNode;
  readonly children: ReactNode;
  /** Whether the Words are still drawn: the screen waits for its content. */
  readonly waiting?: boolean;
}

/** Where the Rarity Test is: the Word asked about, or the top of the Rarity Range it set. */
type RarityTestPhase =
  | { readonly kind: 'asking'; readonly answers: readonly { rarity: Rarity; known: boolean }[] }
  | { readonly kind: 'result'; readonly result: RarityTestResult };

/**
 * The Rarity Test's questions and result (board 11, screens 92–93), the same
 * in onboarding and from Settings: each Word in turn by its Lemma with Stress
 * under a bar of one segment per Word and «{n} з {total} · Чи знаєш ти це
 * слово?», with «Не знаю» and «Знаю» side by side; the last answer applies
 * them all. The result shows the Rarity Range set as a big number, the line
 * «Твоя рідкість — до {n}…», five bars lit up to it and how many Words the
 * reader knew; no range line. With `onAgain` (Settings) it closes
 * on «ГОТОВО» and offers the test again; without it (onboarding) one «Далі»
 * goes on. While `waiting`, the result stays with its buttons off, as the next
 * test is drawn. The caller draws each screen in its own frame.
 */
export function RarityTestQuestions({
  testID,
  words,
  onApply,
  onDone,
  onAgain,
  waiting = false,
  frame,
}: {
  /** The prefix of the screens' and buttons' testIDs. */
  testID: string;
  /** The Words to ask about, in the order asked; undefined while they are drawn, in the same frame. */
  words: readonly RarityTestQuestion[] | undefined;
  /**
   * Applies the answers and resolves to the Rarity Range they set, or to
   * nothing when none was set; it never rejects.
   */
  onApply: (
    answers: readonly { rarity: Rarity; known: boolean }[],
  ) => Promise<RarityTestResult | undefined>;
  /** Goes on from the result, or at once when the answers set no ceiling. */
  onDone: () => void;
  /** Starts the test again from the result; only Settings offers it. */
  onAgain?: (() => void) | undefined;
  /** Whether the next test is being drawn: the result's buttons take no tap until it is. */
  waiting?: boolean | undefined;
  frame: (screen: RarityTestScreen) => ReactNode;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice, strings } = useEdition();
  const [phase, setPhase] = useState<RarityTestPhase>({ kind: 'asking', answers: [] });
  const list = words ?? [];
  /** Whether the answers are applied, so a second tap on the last Word applies nothing. */
  const applied = useRef(false);
  /** The answers given so far, ahead of `phase` until the screen redraws. */
  const given = useRef<readonly { rarity: Rarity; known: boolean }[]>([]);
  /** Whether the next Word is still coming in, so a quick second tap answers nothing (app pass 07.12). */
  const swapping = useRef(false);
  const haptics = useHaptics();
  /** «3 з 10» over the Word asked about. */
  const progressOf = (asked: number) =>
    fill(strings.rarityTest.progress, { n: String(asked + 1), total: String(list.length) });
  // VoiceOver stays on the buttons, so it says where the test is and each next Word.
  const asked = phase.kind === 'asking' ? phase.answers.length : 0;
  const spoken = asked > 0 ? list[asked] : undefined;
  const announcement =
    spoken === undefined
      ? undefined
      : fill(strings.rarityTest.announcement, {
          n: String(asked + 1),
          total: String(list.length),
          word: spoken.accessibilityLabel,
        });
  useEffect(() => {
    if (announcement !== undefined) AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);
  // On a narrow phone (iPhone SE) the Word starts smaller, so a long one keeps clear of the edge.
  const compact = useCompactLayout();
  const lemmaSize = roleSize('heroLemma');
  const lemmaScale = compact ? rarityTestLayout.compactLemma : 1;
  const drawnLemma = {
    fontSize: lemmaSize.fontSize * lemmaScale,
    lineHeight: lemmaSize.lineHeight * lemmaScale,
  };

  const answer = (known: boolean) => {
    const word = list[given.current.length];
    if (word === undefined || swapping.current) return;
    swapping.current = true;
    setTimeout(() => {
      swapping.current = false;
    }, rarityTestLayout.motion.swap);
    haptics.selection();
    const answers = [...given.current, { rarity: word.rarity, known }];
    given.current = answers;
    setPhase({ kind: 'asking', answers });
    if (answers.length < list.length || applied.current) return;
    applied.current = true;
    void onApply(answers).then((result) => {
      if (result === undefined) onDone();
      else setPhase({ kind: 'result', result });
    });
  };

  if (phase.kind === 'result') {
    return frame({
      testID: `${testID}-result`,
      footer:
        onAgain === undefined ? (
          <Button testID={`${testID}-next`} label={strings.rarityTest.next} onPress={onDone} />
        ) : (
          <>
            <Button
              testID={`${testID}-done`}
              variant="inverse"
              label={strings.rarityTest.done}
              disabled={waiting}
              onPress={onDone}
            />
            <QuietButton
              testID={`${testID}-again`}
              label={strings.rarityTest.again}
              disabled={waiting}
              onPress={onAgain}
            />
          </>
        ),
      children: <RarityTestOutcome result={phase.result} />,
    });
  }
  // One frame from the draw on, so the step comes in once.
  if (words === undefined) return frame({ testID, footer: null, children: null, waiting: true });
  const applying = phase.answers.length >= words.length;
  // The last Word stays in place while the answers are applied, until the result comes.
  const at = Math.min(phase.answers.length, words.length - 1);
  const word = words[at];
  return frame({
    testID: `${testID}-question`,
    footer: (
      <View style={styles.pair}>
        <View style={styles.half}>
          <Button
            variant="neutral"
            testID={`${testID}-unknown`}
            label={strings.knowledge.unknown}
            disabled={applying}
            onPress={() => {
              answer(false);
            }}
          />
        </View>
        <View style={styles.half}>
          <Button
            testID={`${testID}-known`}
            label={strings.knowledge.known}
            busy={applying}
            onPress={() => {
              answer(true);
            }}
          />
        </View>
      </View>
    ),
    children: word !== undefined && (
      <>
        {/* The bar and «3 з 10» together, apart from the onboarding's step dots above them. */}
        <View style={styles.progress}>
          <Segments
            count={words.length}
            colorOf={(index) =>
              index < phase.answers.length
                ? colors.accent
                : index === phase.answers.length
                  ? colors.muted
                  : colors.silhouette
            }
            style={rarityTestLayout.progressBar}
          />
          <View style={styles.askLine}>
            {[progressOf(at), '·', strings.rarityTest.question].map((part, index) => (
              <Text
                {...roleTextSize('rarityTestCount')}
                key={index}
                testID={index === 0 ? `${testID}-progress` : undefined}
                {...voice}
                style={[typeStyle('rarityTestCount', tokens), { color: colors.muted }]}
              >
                {part}
              </Text>
            ))}
          </View>
        </View>
        {/* The Stress mark rises over the Lemma's line: it stays clear of the question. */}
        <View style={{ paddingTop: stressMarkRise('heroLemma', tokens, drawnLemma) }}>
          <AskedWord key={at} enters={at > 0} exits={at < words.length - 1}>
            <WholeWordsText
              {...roleTextSize('heroLemma')}
              text={word.lemma}
              typeRole="heroLemma"
              size={drawnLemma}
              testID={`${testID}-lemma`}
              accessibilityLabel={word.accessibilityLabel}
              {...voice}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              style={[typeStyle('heroLemma', tokens), { color: colors.ink }]}
            />
          </AskedWord>
        </View>
      </>
    ),
  });
}

/**
 * The result (screen 93, XSettings t7): a card with the top of the Rarity
 * Range as a big number cut by its top right corner, beside the heading that
 * says the range the test set and whether that changed it, five
 * bars lit up to it, and how many Words the reader knew. The heading wraps
 * between words only, shrinking until its widest word fits, and keeps clear of the number.
 */
function RarityTestOutcome({ result }: { result: RarityTestResult }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice, strings, mixPlace } = useEdition();
  const [lowest] = RARITIES;
  const range = rarityRangeLabel(strings.settings.rarity, { from: lowest, to: result.top });
  return (
    <View
      style={[
        styles.outcome,
        { backgroundColor: colors.surfaceSunken, borderRadius: rarityTestLayout.resultCard.radius },
      ]}
    >
      <DigitText
        {...roleTextSize('rarityTestNumber')}
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[typeStyle('rarityTestNumber', tokens), styles.number, { color: colors.accentText }]}
      >
        {String(result.top)}
      </DigitText>
      <View style={styles.outcomeLine}>
        <WholeWordsText
          {...roleTextSize('rarityTestResult')}
          text={fill(
            result.changed ? strings.rarityTest.resultChanged : strings.rarityTest.resultKept,
            { range },
          )}
          typeRole="rarityTestResult"
          accessibilityRole="header"
          {...voice}
          style={[typeStyle('rarityTestResult', tokens), { color: colors.ink }]}
        />
      </View>
      <View style={styles.outcomeLine}>
        <Segments
          count={RARITIES.length}
          // Rarities 1…5 in order: those up to the ceiling are lit.
          colorOf={(index) => (index < result.top ? colors.accent : colors.silhouette)}
          style={rarityTestLayout.rarityBars}
          lightUp={{ lit: (index) => index < result.top, rest: colors.silhouette }}
        />
      </View>
      <Text
        {...roleTextSize('rarityTestNote')}
        {...voice}
        style={[typeStyle('rarityTestNote', tokens), styles.outcomeNote, { color: colors.muted }]}
      >
        {fill(strings.rarityTest.known[mixPlace], {
          known: String(result.known),
          total: String(result.total),
        })}
      </Text>
    </View>
  );
}

/** The quiet text button under the result's «ГОТОВО». */
function QuietButton({
  testID,
  label,
  disabled,
  onPress,
}: {
  testID: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      {...voice}
      disabled={disabled}
      onPress={onPress}
      style={styles.quiet}
    >
      <Text
        {...roleTextSize('quietAction')}
        style={[typeStyle('quietAction', tokens), { color: tokens.colors.ink }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space[3] },
  progress: { marginTop: rarityTestLayout.progressBar.marginTop, gap: space[2] },
  askLine: { flexDirection: 'row', flexWrap: 'wrap', gap: space[1] },
  half: { flex: 1 },
  outcome: {
    alignSelf: 'stretch',
    overflow: 'hidden',
    paddingVertical: rarityTestLayout.resultCard.paddingVertical,
    paddingHorizontal: rarityTestLayout.resultCard.paddingHorizontal,
    gap: rarityTestLayout.resultCard.gap,
  },
  number: { position: 'absolute', ...rarityTestLayout.number },
  outcomeLine: { maxWidth: rarityTestLayout.resultWidth, marginRight: rarityTestLayout.numberRoom },
  outcomeNote: { maxWidth: rarityTestLayout.noteWidth },
  quiet: { minHeight: minTouchTarget, alignItems: 'center', justifyContent: 'center' },
});
