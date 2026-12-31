import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { smallerTextSize } from '@slovo/core';
import { Pressable, StyleSheet, Text, View, type HostInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import {
  FontSizeProvider,
  useCompactLayout,
  useWordTextSizes,
  type TextSizeStep,
} from '../providers/FontSizeProvider';
import { useTaps } from '../providers/TapsProvider';
import { useFeedPhotoScrim, useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useTokens } from '../providers/TokensProvider';
import { useScrimHole } from '../primitives/FeedPageGround';
import { ScrollMoreHint, useScrollMore } from '../primitives/ScrollMoreHint';
import { TextsSettling, useTextsSettling } from '../primitives/TextFit';
import { useToastFloorRef } from '../primitives/UndoToast';
import { PagerScrollView } from '../primitives/VerticalPager';
import { CoveredScrollContext } from '../primitives/VerticalPagerScrollView';
import { Wedge } from '../primitives/Wedge';
import { useDrawnLines, WholeLinesText, WholeLinesView } from '../primitives/WholeLines';
import { lastLineShown, wholeLinesCut } from '../primitives/whole-lines-cut';
import {
  blockGap,
  calmLook,
  compactCardPadding,
  entryCardFrame,
  minTouchTarget,
  typeStyle,
  wedges,
  roleTextSize,
} from '../tokens';
import { useCalmLook } from './calm-look';
import { capitalised } from './capitalised';
import { SeenDepthContext } from './seen-depth';
import { useStampCover } from './stamp-cover';

/**
 * The colour of the ground under an Entry's tabs, which a clamped tab's last
 * line fades into: the card's surface in the Feed, the screen's background on
 * the Entry screen. Its owner gives it; with none the line does not fade.
 */
export const CardGroundContext = createContext<string | undefined>(undefined);

/**
 * How content sits in the card's fixed frame: whole at a size from the
 * user's down to the floor of its scale, or at the floor clamped to the frame
 * under «Детальніше».
 */
interface Fit {
  readonly size: TextSizeStep;
  readonly clamped: boolean;
}

/**
 * An Entry card's tabs under its head: the selected tab's content
 * in a `FitPanel`, and at the card's foot a `tablist` of `tab`s by their
 * names, a red slanted mark over the selected one (board p1), or over a Feed
 * Background a thin one under its name and no line over the bar, the first
 * selected on opening. A card with one tab draws no tab bar. Nothing moves between
 * tabs, so Reduce Motion has nothing to stop: the tab left stays in sight until
 * the one tapped is measured, and the two change places in one frame (owner 27.12). Under Self-check the tabs are
 * there but disabled, and the panel shows nothing, until the reveal. Given
 * `sources` (while `sourceTab` is on) that are not empty, the last tab is
 * «Джерело», naming each source on its own line, `<testID>-source-<n>`.
 */
export function CardTabs<Tab extends { readonly key: string }>({
  testID,
  tabs: ownTabs,
  nameOf,
  sources: allSources = [],
  disabled = false,
  children,
}: {
  /** The kind of the Entry, which names each tab `<testID>-tab-<key>`. */
  testID: string;
  tabs: readonly [Tab, ...Tab[]];
  /** The tab's name from the Edition's strings. */
  nameOf: (tab: Tab) => string;
  /** The names of the Entry's sources for the last tab «Джерело», given only while `sourceTab` is on. */
  sources?: readonly string[] | undefined;
  /** Self-check conceals the card: the tabs take no tap and the panel stays empty. */
  disabled?: boolean;
  /** What the selected tab shows. */
  children: (tab: Tab) => ReactNode;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice, strings } = useEdition();
  // The Edition's own editing is no source to name.
  const sources = allSources.filter((source) => source !== strings.wordCard.ownSource);
  const [first, ...rest] = ownTabs;
  const tabs: readonly [CardTab<Tab>, ...CardTab<Tab>[]] = [
    { key: first.key, own: first },
    ...rest.map((tab) => ({ key: tab.key, own: tab })),
    ...(sources.length === 0 ? [] : [SOURCE_TAB]),
  ];
  const [selectedKey, setSelectedKey] = useState(tabs[0].key);
  const selected = tabs.find((tab) => tab.key === selectedKey) ?? tabs[0];
  // The tab in sight: the one tapped before stays until the selected one can be seen whole.
  const [shownKey, setShownKey] = useState<string>();
  const left =
    disabled || shownKey === selected.key ? undefined : tabs.find((tab) => tab.key === shownKey);
  const stampCover = useStampCover();
  const toastFloorRef = useToastFloorRef();
  const tapped = useTaps();
  // Over a Feed Background the card leaves its foot to the tab bar; with no bar its text keeps the card's padding there.
  const onPhoto = useOnFeedPhoto();
  const calm = useCalmLook();
  const padding = entryCardFrame.padding.bottom * (useCompactLayout() ? compactCardPadding : 1);
  const foot = onPhoto && !disabled && tabs.length === 1 ? padding : 0;
  const nameOfTab = (tab: CardTab<Tab>) =>
    tab.own === undefined ? strings.wordCard.tabSource : nameOf(tab.own);
  return (
    <View testID={`${testID}-tabs`} style={[styles.tabs, { paddingBottom: foot }]}>
      {/* Another tab starts afresh: at the user's font size, not opened. */}
      {(left === undefined ? [selected] : [left, selected]).map((tab) => (
        <FitPanel
          key={tab.key}
          testID={tab === left ? `${testID}-left` : testID}
          fitKey={tab.key}
          place={left === undefined ? 'alone' : tab === left ? 'left' : 'coming'}
          onShown={setShownKey}
          concealed={disabled}
          foot={foot}
        >
          {disabled
            ? null
            : tab.own === undefined
              ? sources.map((source, index) => (
                  <WholeLinesText
                    {...roleTextSize('meta')}
                    key={index}
                    testID={`${testID}-source-${String(index)}`}
                    {...voice}
                    style={[typeStyle('meta', tokens), { color: colors.muted }]}
                  >
                    {capitalised(source, voice.accessibilityLanguage)}
                  </WholeLinesText>
                ))
              : children(tab.own)}
        </FitPanel>
      ))}
      {/* The room a raised Knowledge Mark stamp covers stays empty, so it hides no line. */}
      {stampCover > 0 && <View testID={`${testID}-stamp-room`} style={{ height: stampCover }} />}
      {tabs.length === 1 ? null : (
        <View
          ref={toastFloorRef}
          accessibilityRole="tablist"
          style={[styles.bar, { borderTopColor: calm ? 'transparent' : colors.line }]}
        >
          {tabs.map((tab) => {
            const on = tab.key === selected.key;
            // A long name shrinks to keep to one line in its column, never breaking mid-word (owner 15.11).
            const name = (
              <Text
                {...roleTextSize(on && !disabled ? 'cardTabSelected' : 'cardTab')}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[
                  on && !disabled
                    ? [typeStyle('cardTabSelected', tokens), { color: colors.ink }]
                    : [typeStyle('cardTab', tokens), { color: colors.muted }],
                  styles.name,
                ]}
              >
                {nameOfTab(tab)}
              </Text>
            );
            return (
              <Pressable
                key={tab.key}
                testID={`${testID}-tab-${tab.key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                accessibilityLabel={nameOfTab(tab)}
                {...voice}
                onPress={() => {
                  // Which tabs readers open is counted as a tap of a named control (ADR 0068).
                  tapped(`${testID}-tab-${tab.key}`);
                  setSelectedKey(tab.key);
                }}
                style={styles.tab}
              >
                {on && !disabled && !calm && (
                  <View testID={`${testID}-tab-${tab.key}-bar`} style={styles.mark}>
                    <Wedge
                      points={wedges.slant}
                      color={colors.accent}
                      width="100%"
                      height={entryCardFrame.tabMark.height}
                    />
                  </View>
                )}
                {calm ? (
                  <View>
                    {name}
                    {on && !disabled && (
                      <View
                        testID={`${testID}-tab-${tab.key}-bar`}
                        style={[styles.calmMark, { backgroundColor: colors.accent }]}
                      />
                    )}
                  </View>
                ) : (
                  name
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** One of the card's tabs: the kind's `own`, or with none the «Джерело» tab. */
type CardTab<Tab> = { readonly key: string; readonly own: Tab } | typeof SOURCE_TAB;

/** The «Джерело» tab, which a kind's own tab keys never take. */
const SOURCE_TAB = { key: 'source', own: undefined } as const;

/**
 * Content that fills the rest of an Entry card's fixed frame:
 * content too tall for it takes the text size a step smaller at a time down
 * the scale in effect to its floor (S of S…XL, «Як у системі» on the ladder),
 * and content too tall even there stays at the floor, clamped to the
 * frame at whole lines, never through one, the last of them, a line of text,
 * fading out where its text ends into the ground its owner gives
 * (`CardGroundContext`, `<testID>-tab-fade`), with «Детальніше» a little under
 * the last line shown (`entryCardFrame.moreGap`), only while the cut hides a
 * line (a clamp that hides none shows the content with no link), inside the room: every `WholeLinesText` and `useWholeBlock` in it reports
 * its lines, and the clip ends under the lowest that fits above the link
 * (`wholeLinesCut`). A tap on it opens the whole content in a
 * scroll inside the room, so the card keeps its frame and only the card
 * scrolls, never the page, with a sign at its foot while more lies below
 * (`<testID>-tab-scroll-more`); content whose clamp would show one line at
 * most opens so at once, with no link; «Сховати» takes «Детальніше»'s place
 * in the room under the scroll, which fills the rest of the room, and clamps
 * the content to the frame again at once: the clip stays drawn under the opened scroll, in sight
 * until every text of the scroll is measured, so neither tap hides a headword (owner 27.12). The card measures the
 * drawn height against the room once both are laid out, on the render after
 * they arrive, so two heights reported in one layout pass are both read. Each
 * size draws its content in a new view, which the device always lays out and
 * reports, even when the smaller size leaves the height as it was (text in a
 * fixed type role). A new `fitKey` (another tab) or text size starts at the
 * user's text size again, clamped. Its parts are `<testID>-tab-panel`,
 * `<testID>-tab-content` and, while clamped, `<testID>-tab-clip` and `<testID>-tab-more`, or once
 * opened, `<testID>-tab-scroll` and `<testID>-tab-less`. It tells `onShown` its
 * `fitKey` once its content is settled and every text in it measured.
 */
function FitPanel({
  testID,
  fitKey,
  place,
  onShown,
  concealed,
  foot,
  children,
}: {
  /** The kind of the Entry, which names the panel's parts. */
  testID: string;
  fitKey: string;
  /**
   * Where it stands as another tab takes its place: `coming` is laid out unseen under the tab
   * `left`, which stays over its room, out of reach, until the coming one is shown.
   */
  place: 'alone' | 'coming' | 'left';
  onShown: (fitKey: string) => void;
  /** Self-check keeps the content out, so the height drawn is not the content's. */
  concealed: boolean;
  /** The empty room under the panel down to the page's foot, which the scrim opens over too. */
  foot: number;
  children: ReactNode;
}) {
  const tokens = useTokens();
  const ground = useContext(CardGroundContext);
  const photoScrim = useFeedPhotoScrim();
  const { strings, voice } = useEdition();
  const { size } = useWordTextSizes();
  const from = size;
  const [fit, setFit] = useState<{ key: string; from: string; fit: Fit }>({
    key: fitKey,
    from,
    fit: { size, clamped: false },
  });
  const fitNow: Fit = fit.key === fitKey && fit.from === from ? fit.fit : { size, clamped: false };
  const [room, setRoom] = useState<number | undefined>(undefined);
  // The drawn height counts only for the tab and text size it was drawn at.
  const drawnAt = `${fitKey} ${from} ${fitNow.size}${fitNow.clamped ? ' clamped' : ''}`;
  const [drawn, setDrawn] = useState<
    { at: string; height: number; concealed: boolean } | undefined
  >(undefined);
  // Content too tall for the room takes the next smaller size, or is clamped at the floor.
  if (!fitNow.clamped && room !== undefined && drawn?.at === drawnAt && drawn.height > room) {
    const smaller = smallerTextSize(fitNow.size);
    setFit({
      key: fitKey,
      from,
      fit:
        smaller === undefined
          ? { size: fitNow.size, clamped: true }
          : { size: smaller, clamped: false },
    });
  }
  // «Детальніше» opens the tab at the size it was tapped on, until «Сховати», another tab or font size;
  // `auto` when the clamp would show too little to offer it (below).
  // `laid` once its scroll's content is laid out.
  const [opened, setOpened] = useState<{ at: string; auto: boolean; laid: boolean } | undefined>(
    undefined,
  );
  const open = fitNow.clamped && opened?.at === drawnAt;
  const texts = useTextsSettling();
  const openedTexts = useTextsSettling();
  // The opened scroll takes the clip's place in sight once every text in it is measured.
  // A coming tab draws no scroll yet: the page has one scroll, the one of the tab still in sight.
  const scrolls = open && place !== 'coming';
  const openShown = scrolls && opened.laid && !openedTexts.waiting;
  const clamped = fitNow.clamped && !open;
  // A tab that opens by itself has no link to leave room for: until its scroll shows, the clip
  // takes the whole room, as the cut would leave one line at most of it in sight.
  const opensItself = open && opened.auto;
  // Clamped content shows whole lines only, «Детальніше» right under the last of them.
  const { lines, report } = useDrawnLines();
  const [linkHeight, setLinkHeight] = useState(0);
  const cut =
    room === undefined
      ? undefined
      : wholeLinesCut(room - linkHeight - entryCardFrame.moreGap, lines);
  // «Детальніше» only when the cut really hides something: a line under it, or content that
  // reports no lines at all (owner check 29.11).
  const hides =
    cut !== undefined && (lines.length === 0 || lines.some((line) => line.bottom > cut));
  const withMore = clamped && hides;
  // A text so large that the clamp shows one line at most over «Детальніше» (the largest system
  // text on the SE) opens into its scroll at once, with no link, so the whole room is text
  // (app pass 07.12, B-30).
  const shownLines = cut === undefined ? 0 : lines.filter((line) => line.bottom <= cut).length;
  if (withMore && lines.length > 0 && shownLines <= 1)
    setOpened({ at: drawnAt, auto: true, laid: false });
  // The opened scroll shows that more of it lies below (app pass 07.12, B-19).
  const scrollMore = useScrollMore();
  // The last line shown fades out at the end of its text, which goes on under «Детальніше»; a block never fades.
  const lastShown = cut === undefined ? undefined : lastLineShown(cut, lines);
  const fadeWidth =
    lastShown?.kind === 'text' ? Math.min(entryCardFrame.moreFade, lastShown.end) : 0;
  // How far down the content the opened scroll has reached, for the tab and size it was drawn at.
  const [scrolled, setScrolled] = useState<{ at: string; depth: number } | undefined>(undefined);
  const onScrolledTo = (depth: number) => {
    scrollMore.onScrolledTo(depth);
    setScrolled((was) =>
      was?.at === drawnAt && was.depth >= depth ? was : { at: drawnAt, depth },
    );
  };
  const openedDepth = scrolls && scrolled?.at === drawnAt ? scrolled.depth : 0;
  const seenDepth =
    room === undefined || place === 'coming'
      ? 0
      : fitNow.clamped && hides
        ? cut
        : fitNow.clamped || (drawn?.at === drawnAt && drawn.height <= room)
          ? Number.POSITIVE_INFINITY
          : 0;
  // The content stays unseen until its size settles: it fits the room or is clamped at the floor,
  // so a tab switch never shows each size it tries (owner's phone 09.12).
  const settled =
    room !== undefined && drawn?.at === drawnAt && (fitNow.clamped || drawn.height <= room);
  const shown = settled && !texts.waiting;
  // Over a Feed Background the page's scrim opens over the room the settled content leaves empty,
  // never while a Card back stands over it. It closes before a changed content is seen.
  const panel = useRef<HostInstance>(null);
  const holeOwner = useId();
  const tellHole = useScrimHole();
  const covered = useContext(CoveredScrollContext);
  const empty = shown && !covered && !fitNow.clamped && drawn.concealed === concealed;
  const textEnd = empty ? drawn.height : undefined;
  useLayoutEffect(() => {
    if (shown) onShown(fitKey);
    tellHole?.(
      holeOwner,
      panel.current,
      textEnd === undefined || room === undefined ? undefined : { from: textEnd, to: room + foot },
    );
  }, [shown, onShown, fitKey, tellHole, holeOwner, textEnd, room, foot]);
  useEffect(() => () => tellHole?.(holeOwner, null, undefined), [tellHole, holeOwner]);
  const content = (
    <WholeLinesView
      key={drawnAt}
      report={report}
      testID={open ? undefined : `${testID}-tab-content`}
      style={[styles.content, styles.overlay, !settled && styles.unseen]}
      onLayout={({ nativeEvent }) => {
        setDrawn({ at: drawnAt, height: nativeEvent.layout.height, concealed });
      }}
    >
      <FontSizeProvider size={fitNow.size}>
        <TextsSettling tell={texts.tell}>
          <SeenDepthContext value={seenDepth}>{children}</SeenDepthContext>
        </TextsSettling>
      </FontSizeProvider>
    </WholeLinesView>
  );
  // «Детальніше» and «Сховати» take only their line in the room, their touch target reaching past it.
  const link = (name: 'more' | 'less', expanded: boolean, onPress: () => void) => (
    <Pressable
      testID={`${testID}-tab-${name}`}
      accessibilityRole="button"
      accessibilityLabel={expanded ? strings.wordCard.tabLess : strings.wordCard.tabMore}
      accessibilityState={{ expanded }}
      {...voice}
      hitSlop={{
        top: Math.max(0, (minTouchTarget - linkHeight) / 2),
        bottom: Math.max(0, (minTouchTarget - linkHeight) / 2),
      }}
      onLayout={({ nativeEvent }) => {
        setLinkHeight(nativeEvent.layout.height);
      }}
      onPress={onPress}
      style={styles.link}
    >
      <Text
        {...roleTextSize('textLink')}
        style={[typeStyle('textLink', tokens), { color: tokens.colors.accentText }]}
      >
        {expanded ? strings.wordCard.tabLess : strings.wordCard.tabMore}
      </Text>
    </Pressable>
  );
  return (
    <View
      ref={panel}
      testID={`${testID}-tab-panel`}
      pointerEvents={place === 'left' ? 'none' : 'auto'}
      accessibilityElementsHidden={place === 'left'}
      importantForAccessibility={place === 'left' ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.room,
        (open || withMore) && styles.linkRoom,
        place === 'coming' && styles.unseen,
        place === 'left' && [styles.overlay, { height: room }],
      ]}
      onLayout={({ nativeEvent }) => {
        setRoom(nativeEvent.layout.height);
      }}
    >
      {!fitNow.clamped && content}
      {/* The clip stays while clamped, so the content keeps its lines whether «Детальніше» shows or
          not, and under the opened scroll, so «Сховати» finds it as it was; only a scroll with no
          «Сховати» lets it go once it shows. */}
      {fitNow.clamped && !(openShown && opened.auto) && (
        <View
          key="clip"
          testID={open ? undefined : `${testID}-tab-clip`}
          pointerEvents={open ? 'none' : 'auto'}
          accessibilityElementsHidden={open}
          importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
          style={[
            styles.clip,
            { height: hides && !opensItself ? cut : room },
            open && styles.overlay,
            openShown && styles.unseen,
          ]}
        >
          {content}
          {hides &&
            !opensItself &&
            lastShown?.kind === 'text' &&
            // Over a photo no one colour is the ground, so the line ends as it is.
            photoScrim === undefined &&
            ground !== undefined &&
            fadeWidth > 0 && (
              <LineEndFade
                testID={open ? undefined : `${testID}-tab-fade`}
                top={lastShown.top}
                left={lastShown.end - fadeWidth}
                width={fadeWidth}
                height={lastShown.bottom - lastShown.top}
                color={ground}
              />
            )}
        </View>
      )}
      {/* Only the card scrolls: the opened tab scrolls in the room, which keeps the frame's height;
          in the Feed a swipe scrolls it and turns the page at its ends. «Сховати» takes
          «Детальніше»'s place under it, so the scroll fills the room down to the link (owner 13.11). */}
      {scrolls && (
        <View key="scroll" style={[styles.scrollBox, !openShown && styles.unseen]}>
          <PagerScrollView
            testID={`${testID}-tab-scroll`}
            contentContainerStyle={styles.scrolled}
            onLayout={scrollMore.onLayout}
            onContentSizeChange={scrollMore.onContentSizeChange}
            onScrolledTo={onScrolledTo}
          >
            <View
              testID={`${testID}-tab-content`}
              style={styles.content}
              onLayout={() => {
                setOpened((now) => (now === undefined || now.laid ? now : { ...now, laid: true }));
              }}
            >
              <FontSizeProvider size={fitNow.size}>
                <TextsSettling tell={openedTexts.tell}>
                  <SeenDepthContext value={openedDepth}>{children}</SeenDepthContext>
                </TextsSettling>
              </FontSizeProvider>
            </View>
          </PagerScrollView>
          {ground !== undefined && (
            <ScrollMoreHint
              more={scrollMore.more}
              color={ground}
              ink={tokens.colors.muted}
              photoScrim={photoScrim?.text}
              testID={`${testID}-tab-scroll-more`}
            />
          )}
        </View>
      )}
      {open &&
        !opened.auto &&
        link('less', true, () => {
          setOpened(undefined);
        })}
      {withMore &&
        link('more', false, () => {
          setOpened({ at: drawnAt, auto: false, laid: false });
        })}
    </View>
  );
}

/**
 * The end of a clamped tab's last line shown fading into the card's ground,
 * `color`, over `width` (`entryCardFrame.moreFade`, or the line's whole text
 * when shorter) up to where its text ends: no line is cut through, so this
 * says the text goes on. It catches no touches and VoiceOver skips it.
 */
function LineEndFade({
  testID,
  top,
  left,
  width,
  height,
  color,
}: {
  testID: string | undefined;
  top: number;
  left: number;
  width: number;
  height: number;
  color: string;
}) {
  const gradient = useId();
  return (
    <Svg
      {...(testID === undefined ? {} : { testID })}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      width={width}
      height={height}
      style={[styles.fade, { top, left }]}
    >
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="1" stopColor={color} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  // The tabs fill what the head leaves of the card's frame.
  tabs: { flexGrow: 1, gap: blockGap },
  // The tabs share the bar's width under its line (board XEntry2, owner 13.11): each column is its
  // name and an equal share of the room left, so every pair of names has the same air between them,
  // and a long name shrinks its column, never the padding between (check 15.11).
  bar: { flexDirection: 'row', borderTopWidth: entryCardFrame.tabBar.line },
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    paddingHorizontal: entryCardFrame.tabBar.nameGap / 2,
    height: entryCardFrame.tabBar.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { textAlign: 'center' },
  // The mark lies over the line, over the middle of its column.
  mark: {
    position: 'absolute',
    top: entryCardFrame.tabMark.top,
    left: entryCardFrame.tabMark.inset,
    right: entryCardFrame.tabMark.inset,
  },
  // As wide as the name it lies under.
  calmMark: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    height: calmLook.tabMark.height,
    marginTop: calmLook.tabMark.gap,
  },
  room: { flexGrow: 1, flexBasis: 0, overflow: 'hidden' },
  // Clamped or opened, the clip or the scroll cuts the content, and the link's touch target may
  // reach out of the room.
  linkRoom: { overflow: 'visible' },
  clip: { overflow: 'hidden' },
  fade: { position: 'absolute' },
  // A little air between the last whole line, or the scroll, and the link, both in the room (owner 13.11).
  link: { alignSelf: 'flex-start', marginTop: entryCardFrame.moreGap },
  content: { gap: entryCardFrame.panelGap },
  // The opened scroll fills the room down to «Сховати», its sign of more over its foot.
  scrollBox: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  // The opened tab's text keeps clear of the scroll bar at the room's right edge (owner 14.11).
  scrolled: { paddingRight: entryCardFrame.scrollGutter },
  // While it fits, the content takes no room of its own, so the frame keeps its height.
  overlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  // Laid out and measured, but not seen until its size settles.
  unseen: { opacity: 0 },
});
