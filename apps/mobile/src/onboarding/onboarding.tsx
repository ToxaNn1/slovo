import type { DailyGoal, MascotState } from '@slovo/contracts';
import type {
  OnboardingStep as Step,
  QuestionnaireOption,
  TimesPickedAt,
  WordCardModel,
} from '@slovo/core';
import {
  CardFeaturesProvider,
  EntryCard,
  noCardFeatures,
  LaterButton,
  OnboardingStep,
  OnboardingSteps,
  OnboardingTitle,
  OnboardingVoiceList,
  OnboardingWelcome,
  Button,
  onboardingLayout,
  PressedTile,
  RarityTestQuestions,
  stepStyles,
  typeStyle,
  useEdition,
  useTokens,
  type RarityTestQuestion,
  roleTextSize,
  DigitText,
  NavigationRow,
  SampleWidget,
  SettingsGroup,
  SwitchRow,
  widgetDrawing,
} from '@slovo/ui';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { MascotAs } from '../mascot-as';
import { useComposition } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { useSampleReading } from '../entries/pronunciation-button';
import { useSettings } from '../settings/settings';
import { logError } from '../diagnostics/log';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useOpenScreen } from '../use-open-screen';
import { rarityTestQuestionOf, useApplyRarityTest } from '../mix/rarity-test';
import { deviceClock } from '../device/device-clock';
import { dateOfTime, timeOfDay } from '../notifications/notification-scheduler';
import { deviceBack } from '../device/device-back';
import { devicePlatform } from '../device/device-platform';
import { TimePickerSheet, timePickerAvailable } from '../notifications/time-picker';
import { StatusBarOver } from '../status-bar';
import { useOnboardingOpen } from '../use-onboarding-open';

const { onboarding: strings } = editionStrings;

/**
 * The app under the onboarding: VoiceOver skips it while the onboarding is
 * open, as the onboarding's own modal hides only its siblings (app pass 07.12).
 */
export function BehindOnboarding({ children }: { children: ReactNode }) {
  const open = useOnboardingOpen();
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden={open}
      importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

/**
 * The onboarding adapter: it draws the step the Core onboarding is
 * on, over the Feed, and passes the taps to it. The Core holds the steps,
 * their order, what each answer sets and the rule that ends them.
 */
export function Onboarding() {
  const { onboarding } = useComposition();
  const state = useSubscribed(onboarding, (module) => module.state);
  const { colors } = useTokens();
  const stepNumber = state.status === 'open' ? state.step.number : undefined;
  // Android's Back goes one step back, and leaves the app from the first step;
  // the tabs leave every press to it while it is open (review 26.12).
  // Taken anew on each step, so it comes before the navigation's own.
  useEffect(() => {
    if (stepNumber === undefined) return undefined;
    return deviceBack.onPress(() => {
      if (stepNumber === 1) deviceBack.leave();
      else void keep('the onboarding', onboarding.back());
      return true;
    });
  }, [stepNumber, onboarding]);
  if (state.status === 'finished') return null;
  const { step } = state;
  const next = () => {
    void keep('the onboarding', onboarding.next());
  };
  // «Пропустити» skips this step alone: past the last one, `next` finishes.
  const skip = next;
  const { number, total } = step;
  // «До слів» leaves the whole onboarding, on the steps between the first and the last.
  const exit =
    number > 1 && number < total
      ? () => {
          void keep('the onboarding', onboarding.finish());
        }
      : undefined;
  // The design draws the Mascot without a line, in each step's own state.
  const mascot = (
    <MascotAs
      state={mascotState[step.kind]}
      ground="accent"
      width={onboardingLayout.mascot.width}
    />
  );
  let shown: ReactNode;
  if (step.kind === 'welcome') {
    shown = (
      <OnboardingWelcome
        step={number}
        total={total}
        hero={undefined}
        mascot={mascot}
        statisticsLine={step.statisticsLine}
        onStart={next}
        onSkip={skip}
      />
    );
  } else if (step.kind === 'firstWord') {
    shown = (
      <FirstWord
        step={step}
        word={step.word}
        mascot={mascot}
        onNext={next}
        onSkip={skip}
        onExit={exit}
      />
    );
  } else if (step.kind === 'voiceStep') {
    shown = <VoiceStep step={step} onNext={next} onSkip={skip} onExit={exit} />;
  } else if (step.kind === 'playStep') {
    shown = <PlayStep step={step} mascot={mascot} onNext={next} onSkip={skip} onExit={exit} />;
  } else if (step.kind === 'dailyGoal') {
    shown = (
      <DailyGoalStep
        // A new step on screen starts from the goal it highlights.
        key={step.number}
        step={step}
        goals={step.goals}
        highlighted={step.highlighted}
        mascot={mascot}
        onDone={(goal) => {
          void keep('the onboarding', onboarding.chooseDailyGoal(goal));
        }}
        onSkip={skip}
        onExit={exit}
      />
    );
  } else if (step.kind === 'notificationTime') {
    shown = (
      <NotificationTimeStep
        // A new step on screen starts from the times it offers.
        key={step.number}
        step={step}
        times={step.times}
        reminder={step.reminder}
        mascot={mascot}
        onChoose={(time, reminder, pickedAt) =>
          keep('the onboarding', onboarding.chooseNotificationTime(time, reminder, pickedAt))
        }
        onSkip={skip}
        onExit={exit}
      />
    );
  } else if (step.kind === 'widgetStep') {
    shown = (
      <WidgetStep
        step={step}
        mascot={mascot}
        onShow={() => onboarding.finish()}
        onSkip={skip}
        onExit={exit}
      />
    );
  } else if (step.kind === 'rarityTest') {
    shown = <RarityTestStep step={step} mascot={mascot} onSkip={skip} onExit={exit} />;
  } else if (step.kind === 'statisticsConsent') {
    shown = (
      <StatisticsConsentStep
        step={step}
        mascot={mascot}
        onChoose={(share) => {
          void keep('the onboarding', onboarding.chooseStatistics(share));
        }}
        onSkip={skip}
        onExit={exit}
      />
    );
  } else {
    shown = (
      <Question
        key={step.kind}
        step={step}
        title={strings[step.kind].title}
        shout={strings[step.kind].shout}
        options={step.kind === 'source' ? step.options.map(ownStore) : step.options}
        mascot={mascot}
        onAnswer={(answerId) => {
          void keep('the onboarding', onboarding.answer(answerId));
        }}
        onLater={next}
        onSkip={skip}
        onExit={exit}
      />
    );
  }
  return (
    // Modal, so VoiceOver stays out of the Feed and the tabs behind it. Opaque, as each step after
    // the first fades in from clear: the Feed and the tabs never show through between two steps.
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
    >
      {/* The panel is dark in both Themes; on iOS the stack under it says so (`ScreenStack`). */}
      <StatusBarOver style="light" />
      <OnboardingSteps>{shown}</OnboardingSteps>
    </View>
  );
}

/** The Mascot's state on each step, as the design poses it. */
const mascotState: Readonly<Record<Step['kind'], MascotState>> = {
  welcome: 'shouts',
  statisticsConsent: 'waits',
  firstWord: 'happy',
  voiceStep: 'waits',
  playStep: 'happy',
  level: 'waits',
  rarityTest: 'waits',
  why: 'waits',
  source: 'waits',
  dailyGoal: 'waits',
  notificationTime: 'waits',
  widgetStep: 'happy',
};

/** Today's Word of the Day on its card, with its Pronunciation, and «Далі». */
function FirstWord({
  step,
  word,
  mascot,
  onNext,
  onSkip,
  onExit,
}: {
  step: Step;
  word: WordCardModel;
  mascot: ReactNode;
  onNext: () => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  return (
    <OnboardingStep
      testID="onboarding-first-word"
      step={step.number}
      total={step.total}
      shout={strings.firstWord.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={<Button testID="onboarding-next" label={strings.firstWord.next} onPress={onNext} />}
      // «ТРИМАЙ!» over the whole screen gives way to the Feed's tabbed card in its fixed frame,
      // which scrolls inside itself.
      intro
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{strings.firstWord.title}</OnboardingTitle>
      </View>
      {/* A bare sample: no Self-check, a still Stress mark, the sources in their tabs. */}
      <CardFeaturesProvider value={noCardFeatures}>
        <EntryCard card={{ kind: 'word', entryId: word.wordId, model: word }} />
      </CardFeaturesProvider>
    </OnboardingStep>
  );
}

/** A step's line under its title, in the Edition's voice. */
function Subtitle({ children }: { children: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <Text
      {...voice}
      {...roleTextSize('stepText')}
      style={[typeStyle('stepText', tokens), { color: colors.muted }]}
    >
      {children}
    </Text>
  );
}

/** The sample Word as its caption shows it, «за-пла́-ва · ім., ж. р.»: its syllables with the stress, and the rest. */
function sampleLine(): { syllables: readonly string[]; rest: string } {
  const { caption, syllables } = edition.narratorVoiceSample;
  const cut = caption.indexOf(' ');
  const shown = (cut < 0 ? caption : caption.slice(0, cut)).split('-');
  return shown.length === syllables.length
    ? { syllables: shown, rest: cut < 0 ? '' : caption.slice(cut) }
    : { syllables, rest: '' };
}

/**
 * «ГОЛОС»: the Narrator Voices in one card. A tap chooses the voice, the same
 * setting as Settings › «Голос диктора», and reads the sample Word in it, the
 * Mascot shouting while it reads; only «ОБИРАЮ» saves the voice chosen, and
 * the skip keeps the setting as it was, even after a voice was listened to.
 */
function VoiceStep({
  step,
  onNext,
  onSkip,
  onExit,
}: {
  step: Step;
  onNext: () => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const { current, update } = useSettings();
  const [chosen, setChosen] = useState(() => edition.narratorVoiceOf(current.narratorVoice).id);
  const sample = useSampleReading();
  const { syllables, rest } = sampleLine();
  const choose = () => {
    update({ narratorVoice: chosen });
    onNext();
  };
  return (
    <OnboardingStep
      testID="onboarding-voice"
      step={step.number}
      total={step.total}
      shout={strings.voiceStep.shout}
      mascot={
        <MascotAs
          state={sample.playing ? 'shouts' : 'waits'}
          ground="accent"
          width={onboardingLayout.mascot.width}
        />
      }
      onSkip={onSkip}
      onExit={onExit}
      footer={<Button testID="onboarding-next" label={strings.voiceStep.next} onPress={choose} />}
      // Only the card scrolls, when the screen is too short for every row.
      framed
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{strings.voiceStep.title}</OnboardingTitle>
        <Subtitle>{strings.voiceStep.subtitle}</Subtitle>
      </View>
      <OnboardingVoiceList
        testID="onboarding-voice-list"
        voices={edition.narratorVoices}
        chosen={chosen}
        playing={sample.playing}
        silent={sample.silent}
        syllables={syllables}
        rest={rest}
        onChoose={(id) => {
          setChosen(id);
          sample.readIn(id);
        }}
      />
    </OnboardingStep>
  );
}

/** «ГРАЙ!»: the Games in one screen, and «Далі». */
function PlayStep({
  step,
  mascot,
  onNext,
  onSkip,
  onExit,
}: {
  step: Step;
  mascot: ReactNode;
  onNext: () => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  return (
    <OnboardingStep
      testID="onboarding-play"
      step={step.number}
      total={step.total}
      shout={strings.playStep.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={<Button testID="onboarding-next" label={strings.playStep.next} onPress={onNext} />}
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{strings.playStep.title}</OnboardingTitle>
        <Subtitle>{strings.playStep.subtitle}</Subtitle>
      </View>
    </OnboardingStep>
  );
}

/**
 * The Rarity Test that «Не знаю» on «Рівень» opens, in the frame of that
 * step: drawn afresh from the Mix, its result sets the Rarity Range and
 * «Далі» goes on. A draw with no Word, or one that fails, goes on at once.
 */
function RarityTestStep({
  step,
  mascot,
  onSkip,
  onExit,
}: {
  step: Step;
  mascot: ReactNode;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const { rarityTest, onboarding } = useComposition();
  const applyRarityTest = useApplyRarityTest();
  const [words, setWords] = useState<readonly RarityTestQuestion[]>();
  // Drawn once per step, from the modules as they stand: a reopen gives new ones, which draw nothing.
  const draw = useEffectEvent(() => rarityTest.draw());
  const onDone = useEffectEvent(() => {
    void keep('the onboarding', onboarding.next());
  });
  useEffect(() => {
    let open = true;
    draw()
      .then((drawn) => {
        if (!open) return;
        if (drawn.length === 0) onDone();
        else setWords(drawn.map(rarityTestQuestionOf));
      })
      .catch((error: unknown) => {
        logError('Could not draw the Rarity Test', error);
        if (open) onDone();
      });
    return () => {
      open = false;
    };
  }, []);
  const done = () => {
    void keep('the onboarding', onboarding.next());
  };

  const frame = ({
    testID,
    footer,
    children,
    waiting,
  }: {
    testID: string;
    footer: ReactNode;
    children: ReactNode;
    waiting?: boolean;
  }) => (
    <OnboardingStep
      testID={testID}
      waiting={waiting}
      step={step.number}
      total={step.total}
      shout={strings.level.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={footer}
    >
      {children}
    </OnboardingStep>
  );
  // One step for the draw and the questions, so it comes in once.
  return (
    <RarityTestQuestions
      testID="onboarding-rarity"
      words={words}
      onApply={applyRarityTest}
      onDone={done}
      frame={frame}
    />
  );
}

/** The store option under the name of this phone's own store; its id, which the analytics count, stays. */
function ownStore(option: QuestionnaireOption): QuestionnaireOption {
  return devicePlatform === 'android' && option.id === 'app-store'
    ? { ...option, label: strings.source.googlePlay }
    : option;
}

/**
 * «Рівень», «Навіщо» or «Звідки?»: one button per option, and «Пізніше», which
 * keeps the defaults. On a short window (iPhone SE) more options than one
 * column holds go two to a row, so all of them and «Пізніше» show unscrolled.
 */
function Question({
  step,
  title,
  shout,
  options,
  mascot,
  onAnswer,
  onLater,
  onSkip,
  onExit,
}: {
  step: Step;
  title: string;
  shout: string;
  options: readonly QuestionnaireOption[];
  mascot: ReactNode;
  onAnswer: (answerId: string) => void;
  onLater: () => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const { height } = useWindowDimensions();
  const paired =
    height < onboardingLayout.short.below && options.length > onboardingLayout.short.columnMost;
  const buttons = options.map(({ id, label }) => (
    <Button
      size="small"
      variant="neutral"
      key={id}
      testID={`onboarding-answer-${id}`}
      label={label}
      // Half a row is narrow: the labels shrink to fit it, all to the one size of the widest.
      sharedLabels={paired ? options.map((option) => option.label) : undefined}
      onPress={() => {
        onAnswer(id);
      }}
    />
  ));
  return (
    <OnboardingStep
      testID="onboarding-question"
      step={step.number}
      total={step.total}
      shout={shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      // Pinned to the bottom edge, where every other step keeps its buttons.
      footer={
        <>
          {paired ? <Pairs>{buttons}</Pairs> : buttons}
          <LaterButton testID="onboarding-later" onPress={onLater} />
        </>
      }
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{title}</OnboardingTitle>
      </View>
    </OnboardingStep>
  );
}

/** Buttons two to a row, of equal width; an odd last one keeps half the row. */
function Pairs({ children }: { children: readonly ReactNode[] }) {
  const rows: ReactNode[][] = [];
  children.forEach((button, index) => {
    if (index % 2 === 0) rows.push([button]);
    else rows.at(-1)?.push(button);
  });
  return rows.map((row, index) => (
    <View key={index} style={styles.pair}>
      {[0, 1].map((at) => (
        <View key={at} style={styles.paired}>
          {row[at]}
        </View>
      ))}
    </View>
  ));
}

/**
 * The Statistics consent (ADR 0210): «Дозволити» and «Не дозволяти», two equal
 * choices, and no «Далі»: the step goes on only with one of them.
 */
function StatisticsConsentStep({
  step,
  mascot,
  onChoose,
  onSkip,
  onExit,
}: {
  step: Step;
  mascot: ReactNode;
  onChoose: (share: boolean) => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const { statisticsConsent: texts } = strings;
  return (
    <OnboardingStep
      testID="onboarding-statistics-consent"
      step={step.number}
      total={step.total}
      shout={texts.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      // Pinned to the bottom edge, where every other step keeps its buttons.
      footer={[
        { share: true, label: texts.allow, testID: 'onboarding-statistics-allow' },
        { share: false, label: texts.deny, testID: 'onboarding-statistics-deny' },
      ].map(({ share, label, testID }) => (
        <Button
          size="small"
          variant="neutral"
          key={testID}
          testID={testID}
          label={label}
          onPress={() => {
            onChoose(share);
          }}
        />
      ))}
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{texts.title}</OnboardingTitle>
        <Subtitle>{texts.subtitle}</Subtitle>
      </View>
    </OnboardingStep>
  );
}

/** A local time `HH:MM` as its row says it: `09:00` as 9:00. */
const shownTime = (time: string): string => time.replace(/^0/, '');

/** Which time the open time picker sets. */
type Picking = 'word' | 'reminder' | undefined;

/**
 * «ДЗИНЬ!» (ADR 0200, amended 26.12): the Word of the Day's time, the evening
 * Reminder's switch, on, and its time while it is on, each time row opening
 * the time picker while the binary has it. «Готово» keeps them and goes on;
 * a Reminder at or before the Word is told and the step stays. «Без
 * нагадувань» turns the notifications off and goes on.
 */
function NotificationTimeStep({
  step,
  times,
  reminder: offeredReminder,
  mascot,
  onChoose,
  onSkip,
  onExit,
}: {
  step: Step;
  times: readonly string[];
  reminder: string;
  mascot: ReactNode;
  onChoose: (
    time: string | undefined,
    reminder: string | undefined,
    pickedAt: TimesPickedAt,
  ) => Promise<'order' | undefined>;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const texts = strings.notificationTime;
  const [word, setWord] = useState(
    () => times[0] ?? edition.userSettingDefaults.notificationTimes[0] ?? offeredReminder,
  );
  const [reminder, setReminder] = useState(offeredReminder);
  const [reminderOn, setReminderOn] = useState(true);
  const [pickedAt, setPickedAt] = useState<TimesPickedAt>({});
  const [picking, setPicking] = useState<Picking>();
  const [refused, setRefused] = useState(false);
  const pickable = timePickerAvailable();
  const open = (slot: Exclude<Picking, undefined>) => () => {
    if (pickable) setPicking(slot);
  };
  const done = () => {
    void onChoose(word, reminderOn ? reminder : undefined, pickedAt).then((answer) => {
      setRefused(answer === 'order');
      if (answer === 'order') AccessibilityInfo.announceForAccessibility(texts.orderHint);
    });
  };
  return (
    <OnboardingStep
      testID="onboarding-notification-time"
      step={step.number}
      total={step.total}
      shout={texts.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={
        <>
          <Button testID="onboarding-time-done" label={texts.done} onPress={done} />
          <Button
            size="small"
            variant="neutral"
            testID="onboarding-time-none"
            label={texts.none}
            onPress={() => {
              void onChoose(undefined, undefined, {});
            }}
          />
        </>
      }
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{texts.title}</OnboardingTitle>
      </View>
      <SettingsGroup>
        <NavigationRow
          testID="onboarding-time-word"
          label={texts.word}
          subtitle={texts.wordLine}
          value={shownTime(word)}
          onPress={open('word')}
        />
        <SwitchRow
          testID="onboarding-time-reminder-switch"
          label={texts.reminder}
          subtitle={texts.reminderLine}
          value={reminderOn}
          onChange={(on) => {
            setReminderOn(on);
            setRefused(false);
          }}
        />
        {reminderOn && (
          <NavigationRow
            testID="onboarding-time-reminder"
            label={texts.reminderTime}
            value={shownTime(reminder)}
            onPress={open('reminder')}
          />
        )}
      </SettingsGroup>
      {refused && (
        <Text
          {...voice}
          {...roleTextSize('hint')}
          style={[typeStyle('hint', tokens), { color: colors.ink }]}
        >
          {texts.orderHint}
        </Text>
      )}
      <TimePickerSheet
        visible={picking !== undefined}
        value={dateOfTime(picking === 'reminder' ? reminder : word, deviceClock.now())}
        onPick={(picked) => {
          const time = timeOfDay(picked);
          if (picking === 'reminder') setReminder(time);
          else setWord(time);
          const now = deviceClock.now();
          setPickedAt((before) =>
            picking === 'reminder' ? { ...before, reminder: now } : { ...before, word: now },
          );
          setPicking(undefined);
          setRefused(false);
        }}
        onClose={() => {
          setPicking(undefined);
        }}
      />
    </OnboardingStep>
  );
}

/**
 * «НА ВИДУ!», the last step on a device with home-screen widgets: the medium
 * widget drawn with a Word of the Edition, «Показати, як», which finishes the
 * onboarding and opens Settings › «Віджети», and «Пізніше», which finishes it.
 */
function WidgetStep({
  step,
  mascot,
  onShow,
  onSkip,
  onExit,
}: {
  step: Step;
  mascot: ReactNode;
  onShow: () => Promise<void>;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const openScreen = useOpenScreen();
  const { voice } = useEdition();
  const texts = strings.widgetStep;
  // A second tap while the first finishes the onboarding does nothing.
  const showing = useRef(false);
  const show = () => {
    if (showing.current) return;
    showing.current = true;
    void keep('the onboarding', onShow()).then(() => {
      openScreen('/settings/widgets');
    });
  };
  return (
    <OnboardingStep
      testID="onboarding-widget"
      step={step.number}
      total={step.total}
      shout={texts.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={
        <>
          <Button testID="onboarding-widget-show" label={texts.show} onPress={show} />
          <LaterButton testID="onboarding-later" onPress={onSkip} />
        </>
      }
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{texts.title}</OnboardingTitle>
        <Subtitle>{texts.line}</Subtitle>
      </View>
      {/* A picture of the widget: VoiceOver reads it as one image, its Word and Definition. */}
      <View
        accessible
        {...voice}
        accessibilityRole="image"
        accessibilityLabel={`${texts.sample.lemma}. ${texts.sample.definition}`}
        style={styles.widgetSample}
      >
        <SampleWidget
          testID="onboarding-widget-sample"
          size="medium"
          mode={editionStrings.widget.allEntries}
          lemma={texts.sample.lemma}
          definition={texts.sample.definition}
        />
      </View>
    </OnboardingStep>
  );
}

/** The Daily Goal: a tile per goal in Words, the highlighted one picked, and «Готово», which sets it. */
function DailyGoalStep({
  step,
  goals,
  highlighted,
  mascot,
  onDone,
  onSkip,
  onExit,
}: {
  step: Step;
  goals: readonly DailyGoal[];
  highlighted: DailyGoal;
  mascot: ReactNode;
  onDone: (goal: DailyGoal) => void;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const [picked, setPicked] = useState(highlighted);
  return (
    <OnboardingStep
      testID="onboarding-daily-goal"
      step={step.number}
      total={step.total}
      shout={strings.dailyGoal.shout}
      mascot={mascot}
      onSkip={onSkip}
      onExit={onExit}
      footer={
        <Button
          testID="onboarding-done"
          label={strings.dailyGoal.done}
          onPress={() => {
            onDone(picked);
          }}
        />
      }
    >
      <View style={stepStyles.heading}>
        <OnboardingTitle>{strings.dailyGoal.title}</OnboardingTitle>
        <Subtitle>{strings.dailyGoal.subtitle}</Subtitle>
      </View>
      <View style={styles.goals}>
        {goals.map((goal) => {
          const selected = goal === picked;
          const ink = selected ? colors.onAccent : colors.ink;
          return (
            <View key={goal} style={styles.goal}>
              <PressedTile
                testID={`onboarding-daily-goal-${String(goal)}`}
                tone={selected ? 'accent' : 'tile'}
                radius={onboardingLayout.goalTile.radius}
                accessibilityLabel={`${String(goal)} ${strings.dailyGoal.unit}`}
                accessibilityState={{ selected }}
                faceStyle={styles.goalFace}
                onPress={() => {
                  setPicked(goal);
                }}
              >
                <DigitText
                  {...roleTextSize('goalNumber')}
                  style={[typeStyle('goalNumber', tokens), { color: ink }]}
                >
                  {String(goal)}
                </DigitText>
                <Text
                  {...roleTextSize('goalUnit')}
                  style={[typeStyle('goalUnit', tokens), { color: ink }]}
                >
                  {strings.dailyGoal.unit}
                </Text>
              </PressedTile>
            </View>
          );
        })}
      </View>
    </OnboardingStep>
  );
}

const styles = StyleSheet.create({
  // The room of the sample's hard shadow, which the scroll's end cut off on the smallest phone.
  widgetSample: { paddingBottom: widgetDrawing.shadow },
  // The gap a short window puts between its buttons, across a row as down the column.
  pair: { flexDirection: 'row', gap: onboardingLayout.short.gap },
  paired: { flex: 1 },
  goals: { flexDirection: 'row', gap: onboardingLayout.goalTile.gap },
  goal: { flex: 1 },
  goalFace: {
    height: onboardingLayout.goalTile.height,
    alignItems: 'center',
    justifyContent: 'center',
    gap: onboardingLayout.goalTile.lineGap,
  },
});
