import { fill } from '@slovo/contracts';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackHeader } from '../primitives/BackHeader';
import { IconButton } from '../primitives/IconButton';
import { PressedTile } from '../primitives/PressedTile';
import { useToastFloorRef } from '../primitives/UndoToast';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useEdition } from '../providers/EditionProvider';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { BrandFonts, useTokens } from '../providers/TokensProvider';
import type { ScreenSize } from '../share/WallpaperCard';
import {
  fontScaleCap,
  offsetShadow,
  roleAt,
  roleTextSize,
  tightLineDrop,
  typeStyle,
  wallpaperGuide,
} from '../tokens';
import { GuideMark } from './GuideMark';
import { GuideSentence } from './GuideSentence';
import { GuideBar, GuideBubble, GuideMascot } from './WallpaperGuideMotion';
import { useGuideSize } from './wallpaper-guide-size';

/** The day and the time on the drawn lock screen, e.g. «неділя, 27 грудня» and «20:30». */
export interface LockScreenClock {
  readonly day: string;
  readonly time: string;
}

/** How the guide wants the reader's wallpaper drawn: its size, and whether its meaning has room. */
export interface GuideWallpaperLook extends ScreenSize {
  readonly meaningShown: boolean;
}

/**
 * The daily wallpaper guide «Шпалери» (board 16 Б): the lock screen the reader will get, then
 * the steps of the Shortcuts automation, one to a screen, each said by the Mascot with the
 * buttons of Shortcuts drawn in the sentence, and last what to look over. «Назад» goes a page
 * back, from the first one to `onClose`, as does «Готово» on the last. It keeps its place while
 * the reader is in Shortcuts. On each page VoiceOver starts at the step's number or the heading.
 */
export function WallpaperGuide({
  wallpaper,
  clock,
  onOpenShortcuts,
  onClose,
  testID,
}: {
  /** Draws the reader's wallpaper at the size given, with its meaning or its place left empty. */
  wallpaper: (look: GuideWallpaperLook) => ReactNode;
  clock: LockScreenClock;
  onOpenShortcuts: () => void;
  onClose: () => void;
  testID: string;
}) {
  const { colors } = useTokens();
  const { strings: all, voice } = useEdition();
  const { at } = useGuideSize();
  const { top, bottom } = useSafeAreaInsets();
  const toastFloorRef = useToastFloorRef();
  const strings = all.settings.wallpaper;
  const total = strings.steps.length;
  /** The page the reader is on and the one before: 0 is the first, 1 to `total` the steps, and past them the check. */
  const [{ page, from }, setPlace] = useState<{ page: number; from?: number }>({ page: 0 });
  /** What VoiceOver starts at on a page that takes the place of another. */
  const landing = useRef<HostInstance>(null);
  const step = strings.steps[page - 1];

  const place = (template: string, n: number) =>
    fill(template, { n: String(n), total: String(total) });

  const turnTo = (next: number) => {
    setPlace({ page: next, from: page });
  };
  const back = {
    label: all.back,
    testID: `${testID}-back`,
    onPress: () => {
      if (page === 0) onClose();
      else turnTo(page - 1);
    },
  };
  const next = () => {
    turnTo(page + 1);
  };

  if (page === 0) {
    return (
      <Intro
        testID={testID}
        wallpaper={wallpaper}
        clock={clock}
        returned={from !== undefined}
        back={back}
        onStart={next}
      />
    );
  }

  const { overInset, least } = wallpaperGuide.bottom;
  return (
    <View
      testID={testID}
      style={[
        styles.page,
        {
          gap: at(wallpaperGuide.gap),
          paddingHorizontal: at(wallpaperGuide.side),
          paddingTop: top + wallpaperGuide.top,
          paddingBottom: Math.max(bottom + overInset, least),
          backgroundColor: colors.background,
        },
      ]}
    >
      {step === undefined ? (
        <BackHeader titleRole="settingsSubTitle" title={strings.title} back={back} />
      ) : (
        <View style={styles.header}>
          <IconButton
            testID={back.testID}
            icon="back"
            accessibilityLabel={back.label}
            onPress={back.onPress}
          />
          <View
            ref={landing}
            testID={`${testID}-progress`}
            accessible
            accessibilityRole="header"
            accessibilityLabel={place(strings.progressLabel, page)}
            {...voice}
            style={styles.progress}
          >
            <GuideBar n={page} from={from ?? 0} total={total} />
            <Count>{place(strings.progress, page)}</Count>
          </View>
        </View>
      )}
      <View style={[styles.stage, { gap: at(wallpaperGuide.stageGap) }]}>
        <GuideBubble key={page} landing={landing} testID={`${testID}-bubble`}>
          {step === undefined ? <Check heading={landing} /> : <GuideSentence sentence={step} />}
        </GuideBubble>
        <GuideMascot state={step === undefined ? 'celebrates' : 'waits'} line={page} />
      </View>
      <View ref={toastFloorRef} style={styles.buttons}>
        {/* The first step is done in the phone's own settings, so Shortcuts waits for the second. */}
        {page > 1 && (
          <View style={styles.quiet}>
            <GuideButton
              testID={`${testID}-open-shortcuts`}
              quiet
              label={strings.openShortcuts}
              onPress={onOpenShortcuts}
            />
          </View>
        )}
        <View style={styles.main}>
          {step === undefined ? (
            <GuideButton testID={`${testID}-done`} label={strings.check.done} onPress={onClose} />
          ) : (
            <GuideButton testID={`${testID}-next`} arrow label={strings.next} onPress={next} />
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * The first page: the reader's wallpaper under the clock of a lock screen, and over its foot
 * the panel that says what this is and starts the steps. The drawing is a picture: VoiceOver
 * skips it, the heading says what it shows. The headword stays in sight over the panel, however
 * tall the text size makes it: the drawing moves up, without the meaning the panel would cut and,
 * once it would run under the status bar, without the clock.
 */
function Intro({
  wallpaper,
  clock,
  returned,
  back,
  onStart,
  testID,
}: {
  wallpaper: (look: GuideWallpaperLook) => ReactNode;
  clock: LockScreenClock;
  /** Whether the reader came back to it from the steps. */
  returned: boolean;
  back: { label: string; testID: string; onPress: () => void };
  onStart: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings: all, voice } = useEdition();
  const strings = all.settings.wallpaper.intro;
  const { at, text } = useGuideSize();
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = useCompactLayout();
  const [panelHeight, setPanelHeight] = useState<number>();
  const { intro, side } = wallpaperGuide;
  // Until the panel is measured, as on the boards: the iPhone SE's covers the meaning.
  const covers = panelHeight === undefined ? compact : panelHeight > height * intro.coversFrom;
  const inSight = height - (panelHeight ?? 0);
  const lift = Math.max(0, width * intro.wordEnd - inSight);
  const clockTop = width * wallpaperGuide.clock.top;
  const heading = useRef<HostInstance>(null);
  useEffect(() => {
    if (!returned || heading.current === null) return;
    AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, [returned]);
  return (
    <View testID={testID} style={[styles.page, { backgroundColor: colors.background }]}>
      <View
        testID={`${testID}-lock-screen`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.lockScreen, { top: -lift }]}
      >
        {wallpaper({ width, height: width * at(intro.aspect), meaningShown: !covers })}
        {clockTop - lift >= top && (
          <BrandFonts>
            <GuideClock clock={clock} width={width} />
          </BrandFonts>
        )}
      </View>
      <View style={[styles.introBack, { top: top + wallpaperGuide.top, left: at(side) }]}>
        <IconButton
          testID={back.testID}
          icon="back"
          accessibilityLabel={back.label}
          onPress={back.onPress}
        />
      </View>
      <View
        testID={`${testID}-panel`}
        onLayout={(event) => {
          setPanelHeight(event.nativeEvent.layout.height);
        }}
        style={styles.panel}
      >
        <Wedge points={RISING_EDGE} color={colors.surface} width="100%" height={intro.rise} />
        <ScrollView
          alwaysBounceVertical={false}
          style={{ backgroundColor: colors.surface }}
          contentContainerStyle={[
            styles.panelContent,
            {
              paddingHorizontal: at(side),
              paddingBottom: Math.max(bottom + wallpaperGuide.top, at(intro.paddingBottom)),
            },
          ]}
        >
          <Heading ref={heading} typeRole="wallpaperGuideTitle" text={strings.title} />
          <Text
            {...roleTextSize('wallpaperGuideText')}
            {...voice}
            style={[
              typeStyle('wallpaperGuideText', tokens),
              text('wallpaperGuideText'),
              { color: colors.muted },
            ]}
          >
            {strings.text}
          </Text>
          <View style={styles.start}>
            <GuideButton testID={`${testID}-start`} label={strings.start} onPress={onStart} />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/** The picture's clock of a lock screen `width` wide, in the brand's font as the wallpaper under it. */
function GuideClock({ clock, width }: { clock: LockScreenClock; width: number }) {
  const tokens = useTokens();
  const { colors } = tokens;
  return (
    <View style={[styles.clock, { top: width * wallpaperGuide.clock.top }]}>
      <Text
        {...roleTextSize('wallpaperGuideDay')}
        style={[
          typeStyle('wallpaperGuideDay', tokens),
          roleAt('wallpaperGuideDay', tokens, width * wallpaperGuide.clock.day),
          { color: colors.ink },
        ]}
      >
        {clock.day}
      </Text>
      <Text
        {...roleTextSize('wallpaperGuideTime')}
        style={[
          typeStyle('wallpaperGuideTime', tokens),
          roleAt('wallpaperGuideTime', tokens, width * wallpaperGuide.clock.time),
          { color: colors.ink },
        ]}
      >
        {clock.time}
      </Text>
    </View>
  );
}

/** The panel's top edge, climbing to the right. */
const RISING_EDGE = [
  [0, 1],
  [1, 0],
  [1, 1],
] as const;

/** The last page's bubble: the heading and the lines to look over, each after a ticked box. */
function Check({ heading }: { heading: RefObject<HostInstance | null> }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings: all, voice } = useEdition();
  const { title, items } = all.settings.wallpaper.check;
  const { at, text } = useGuideSize();
  const { check } = wallpaperGuide;
  return (
    <View style={styles.check}>
      <Heading ref={heading} typeRole="wallpaperGuideCheckTitle" text={title} />
      <View style={[styles.items, { gap: at(check.gap) }]}>
        {items.map((item) => (
          <View key={item} style={styles.item}>
            <View style={[styles.box, { backgroundColor: colors.accent }]}>
              <GuideMark name="tick" color={colors.onAccent} size={check.tick} />
            </View>
            <Text
              {...roleTextSize('wallpaperGuideCheck')}
              {...voice}
              style={[
                typeStyle('wallpaperGuideCheck', tokens),
                text('wallpaperGuideCheck'),
                styles.itemText,
                { color: colors.ink },
              ]}
            >
              {item}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The heading of the first page or the last, whole for VoiceOver to start at. */
function Heading({
  ref,
  typeRole,
  text: words,
}: {
  ref: RefObject<HostInstance | null>;
  typeRole: 'wallpaperGuideTitle' | 'wallpaperGuideCheckTitle';
  text: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { text } = useGuideSize();
  return (
    <View ref={ref} accessible accessibilityRole="header" accessibilityLabel={words} {...voice}>
      <WholeWordsText
        {...roleTextSize(typeRole)}
        text={words}
        typeRole={typeRole}
        size={text(typeRole)}
        style={[typeStyle(typeRole, tokens), { color: tokens.colors.ink }]}
      />
    </View>
  );
}

/** «1 з 4» at the end of the bar. */
function Count({ children }: { children: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('wallpaperGuideCount')}
      {...voice}
      style={[typeStyle('wallpaperGuideCount', tokens), { color: tokens.colors.ink }]}
    >
      {children}
    </Text>
  );
}

/** A button at the foot of the guide: the red one, with the arrow of «Далі» or none, or the quiet one beside it. */
function GuideButton({
  label,
  onPress,
  quiet = false,
  arrow = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  arrow?: boolean;
  testID: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { text } = useGuideSize();
  const { fontScale } = useWindowDimensions();
  const sounds = useInterfaceSounds();
  const color = quiet ? tokens.colors.ink : tokens.colors.onAccent;
  const role = quiet ? 'wallpaperGuideQuiet' : 'buttonLabelPanel';
  return (
    <PressedTile
      testID={testID}
      tone={quiet ? 'tile' : 'accent'}
      radius={wallpaperGuide.button.radius}
      accessibilityLabel={label}
      onPress={() => {
        sounds.play('tap');
        onPress();
      }}
      faceStyle={[
        styles.face,
        quiet && { borderWidth: StyleSheet.hairlineWidth, borderColor: tokens.colors.line },
      ]}
    >
      <Text
        {...roleTextSize(role)}
        {...voice}
        style={[
          typeStyle(role, tokens),
          quiet && text('wallpaperGuideQuiet'),
          styles.label,
          { color },
          // iOS draws the label's tight line high; this sets its capitals level with the arrow.
          Platform.OS === 'ios' && {
            transform: [
              { translateY: tightLineDrop(role) * Math.min(fontScale, fontScaleCap.number) },
            ],
          },
        ]}
      >
        {label}
      </Text>
      {arrow && <GuideMark name="next" color={color} size={wallpaperGuide.button.arrow} />}
    </PressedTile>
  );
}

const { button, check, intro, progress } = wallpaperGuide;

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: wallpaperGuide.headerGap },
  progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: progress.textGap },
  stage: { flex: 1, justifyContent: 'center' },
  // The buttons' edge hangs under their place, as the board draws it.
  buttons: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: button.gap,
    marginBottom: -offsetShadow.rest.depth,
  },
  quiet: { flex: button.quietShare },
  main: { flex: 1 },
  face: {
    minHeight: button.height,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: button.inner,
    paddingHorizontal: button.side,
  },
  label: { flexShrink: 1, textAlign: 'center' },
  lockScreen: { position: 'absolute', left: 0, right: 0 },
  clock: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  introBack: { position: 'absolute' },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '100%' },
  panelContent: { gap: intro.gap, paddingTop: intro.paddingTop - intro.rise },
  start: { marginTop: intro.buttonTop, marginBottom: -offsetShadow.rest.depth },
  check: { gap: wallpaperGuide.bubble.gap },
  items: { paddingTop: check.top },
  item: { flexDirection: 'row', alignItems: 'center', gap: check.textGap },
  box: {
    width: check.box,
    height: check.box,
    borderRadius: check.boxRadius,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ skewX: check.skew }],
  },
  itemText: { flexShrink: 1 },
});
