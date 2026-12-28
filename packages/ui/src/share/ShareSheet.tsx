'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { SLIDE_IN } from '../primitives/BottomSheetMotion';
import { Button } from '../primitives/Button';
import { ToastFace } from '../primitives/UndoToast';
import { useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { BrandFonts, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  roleTextSize,
  shareImage,
  shareSheet,
  space,
  typeStyle,
  withAlpha,
  type ShareCardFormat,
} from '../tokens';
import { LockScreen, type LockScreenTexts } from './LockScreen';
import { SHARE_CARD, ShareCard, type ShareCardProps } from './ShareCard';
import { type ScreenSize, WallpaperCard } from './WallpaperCard';

/** How long the toast stays, as the undo toast does. */
const TOAST_MS = 4000;
/** The toast's fade in, as the undo toast's. */
const FADE_MS = 200;

/** What sharing came to, as the shell reports it. */
export type ShareSheetOutcome = 'closed' | 'failed';

/** A format of the sheet: a Share Card's, or the wallpaper of a Word. */
export type ShareSheetFormat = ShareCardFormat | 'wallpaper';

/** What saving the picture to Photos came to, as the shell reports it. */
export type PhotosSaveOutcome = 'saved' | 'denied' | 'failed';

/** What a Word's wallpaper needs of this phone. */
export interface ShareSheetWallpaper extends ScreenSize {
  /** The date and the time the lock screen over the preview shows, asked as the sheet opens. */
  readonly lockScreen: () => LockScreenTexts;
}

/** Saving to Photos, where the phone can. */
export interface ShareSheetPhotos {
  /**
   * This phone's screen in points, where a Word also comes as a wallpaper: the
   * picture is drawn at its size and captured at its pixels.
   */
  wallpaper: ShareSheetWallpaper | undefined;
  /** Captures the picture in the view, drawn in the format, and saves it to Photos; resolves once saving is over. */
  onSave: (view: HostInstance, format: ShareSheetFormat) => Promise<PhotosSaveOutcome>;
  /** Opens SLOVO's page in the system settings, where the reader allows Photos. */
  onOpenSettings: () => void;
}

/** Captures the picture in the view, drawn in the format, and shares it; resolves once sharing is over. */
type OnShare = (view: HostInstance, format: ShareSheetFormat) => Promise<ShareSheetOutcome>;

/**
 * The share sheet (board 15 Б), as tall as the screen allows: the title, a live
 * preview of the Share Card with a tile for each format beside it, and
 * «Поділитися», which hands the shell the card laid out off screen at the size
 * of its format's image (`shareImage`, in points at the screen's scale) to
 * capture and share. A Word's card adds a third format with the `wallpaper` of
 * `photos`, «Шпалери»: the Word drawn at this phone's screen, whose preview
 * alone shows the lock screen over it. It opens in `initialFormat` and reports
 * each format the reader picks, so the shell can open it in the last one; a
 * card with no wallpaper opens a wallpaper format as the Story. Once the system
 * share sheet closes, shared or cancelled, the sheet closes too; when sharing
 * fails, a short toast says so and the sheet stays open to try again. With
 * `photos`, «Зберегти» under it saves the same picture to Photos and then says
 * «Збережено»; a save that came to nothing says why in one line under them, a
 * denied one with a button to the system settings, and a saved wallpaper how
 * to set it. The preview shows a card only once it has settled at its size,
 * and keeps the card of the format it showed until the one picked has settled;
 * its frame then takes the new format's shape (at once under Reduce Motion).
 * The card the image is drawn from comes once the sheet has slid in: either
 * button waits from the tap for that card and takes no second tap until
 * sharing or saving is over. A tap on the scrim, a drag down on its top or its
 * preview (QA 10.12) or VoiceOver's escape closes it without sharing. Needs a
 * `SafeAreaProvider` above it.
 */
export function ShareSheet({
  visible,
  initialFormat,
  onFormatChange,
  onShare,
  onClose,
  photos,
  ...card
}: ShareCardProps & {
  visible: boolean;
  /** The format the sheet opens in. */
  initialFormat: ShareSheetFormat;
  onFormatChange: (format: ShareSheetFormat) => void;
  onShare: OnShare;
  onClose: () => void;
  /** Saving to Photos; undefined where the phone cannot. */
  photos?: ShareSheetPhotos | undefined;
}) {
  /** Whether the preview shows its card: the sheet slides in with it, not while it is still drawn. */
  const [cardDrawn, setCardDrawn] = useState(false);
  return (
    <BottomSheet
      visible={visible}
      ready={cardDrawn}
      onClose={onClose}
      testID="share-sheet"
      tone="surfaceSunken"
      top="grabber"
      full
    >
      <ShareSheetContent
        card={card}
        initialFormat={initialFormat}
        onFormatChange={onFormatChange}
        onShare={onShare}
        onClose={onClose}
        photos={photos}
        onCardDrawn={setCardDrawn}
      />
    </BottomSheet>
  );
}

/** The sheet's content, mounted while it is open, so a toast never outlives it. */
function ShareSheetContent({
  card,
  initialFormat,
  onFormatChange,
  onShare,
  onClose,
  photos,
  onCardDrawn,
}: {
  card: ShareCardProps;
  initialFormat: ShareSheetFormat;
  onFormatChange: (format: ShareSheetFormat) => void;
  onShare: OnShare;
  onClose: () => void;
  photos: ShareSheetPhotos | undefined;
  /** Whether a card of the preview is drawn, so the sheet may slide in; false as the content goes. */
  onCardDrawn: (drawn: boolean) => void;
}) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const { strings, voice } = useEdition();
  const compact = useCompactLayout();
  const layout = shareSheet[compact ? 'compact' : 'regular'];
  const { body } = card.content;
  // Only a Word has a wallpaper.
  const wallpaper = body.kind === 'word' ? photos?.wallpaper : undefined;
  const [lockScreenTexts] = useState(() => wallpaper?.lockScreen());
  const { width, height } = useWindowDimensions();
  const captured = useRef<HostInstance>(null);
  const sharing = useRef(false);
  const savingNow = useRef(false);
  // Each failure shows a toast of its own.
  const [failures, setFailures] = useState(0);
  const [format, setFormat] = useState<ShareSheetFormat>(
    initialFormat === 'wallpaper' && wallpaper === undefined ? 'story' : initialFormat,
  );
  /** What the last save to Photos came to, and the format it saved. */
  const [saved, setSaved] = useState<{ format: ShareSheetFormat; outcome: PhotosSaveOutcome }>();
  // A save that ends after the reader changed the format says nothing about the new one.
  const outcome = saved?.format === format ? saved.outcome : undefined;
  const sizeOf = (each: ShareSheetFormat): ScreenSize =>
    each === 'wallpaper' ? (wallpaper ?? SHARE_CARD.story) : SHARE_CARD[each];
  /** The format whose card the preview shows: none until the first has settled. */
  const [shownFormat, setShownFormat] = useState<ShareSheetFormat>();
  /** Whether the card the image is drawn from is on: once the sheet has slid in. */
  const [copyOn, setCopyOn] = useState(false);
  /** The format the image's card has settled in. */
  const [copySettled, setCopySettled] = useState<ShareSheetFormat>();
  /**
   * The format being captured while a share or a save is under way: the image's card stays
   * in it, so a format picked meanwhile never changes the picture taken.
   */
  const [capturing, setCapturing] = useState<{ format: ShareSheetFormat; picks: number }>();
  /** How many times a format was picked: each pick mounts the image's card afresh, once it is free. */
  const [picks, setPicks] = useState(0);
  const captureFormat = capturing?.format ?? format;
  const captureKey = `${captureFormat}-${String(capturing?.picks ?? picks)}`;
  /** The button tapped, «Поділитися» or the one that saves, until it is over. */
  const [asked, setAsked] = useState<'share' | 'save'>();
  /** The height the title and the buttons leave the preview. */
  const [room, setRoom] = useState<number>();
  const frameOf = (each: ShareSheetFormat) => {
    const card = sizeOf(each);
    const scale = Math.min(
      1,
      (width - 2 * layout.side - layout.tile.width - shareSheet.previewGap) / card.width,
      Math.min(height * layout.preview, room ?? Infinity) / card.height,
    );
    return { width: card.width * scale, height: card.height * scale };
  };
  const { frameStyle, frameWidth } = useMorphingFrame(shownFormat, frameOf(shownFormat ?? format));

  // A sheet opened again draws its card anew, and waits for it again.
  useEffect(
    () => () => {
      onCardDrawn(false);
    },
    [onCardDrawn],
  );
  // The sheet slides in from when its first card is drawn.
  const sliding = shownFormat !== undefined;
  useEffect(() => {
    if (!sliding) return;
    const slidIn = setTimeout(() => {
      setCopyOn(true);
    }, SLIDE_IN.duration);
    return () => {
      clearTimeout(slidIn);
    };
  }, [sliding]);

  /** What saving came to, in one line: a wallpaper's also says how to set it. */
  const outcomeText = (came: PhotosSaveOutcome, at: ShareSheetFormat) =>
    came === 'saved' && at === 'wallpaper'
      ? strings.share.wallpaper.saved
      : strings.share.photos[came];
  // A saved card needs no line: its button says so, and the preview keeps its size.
  const note =
    outcome === undefined || (outcome === 'saved' && format !== 'wallpaper')
      ? undefined
      : outcomeText(outcome, format);

  const save = useEffectEvent(async () => {
    if (savingNow.current || captured.current === null || photos === undefined) return;
    savingNow.current = true;
    const at = format;
    setCapturing({ format: at, picks });
    let came: PhotosSaveOutcome;
    try {
      came = await photos.onSave(captured.current, at);
    } catch {
      came = 'failed';
    } finally {
      savingNow.current = false;
      setCapturing(undefined);
    }
    setAsked((was) => (was === 'save' ? undefined : was));
    setSaved({ format: at, outcome: came });
    AccessibilityInfo.announceForAccessibility(outcomeText(came, at));
  });

  const share = useEffectEvent(async () => {
    if (sharing.current || captured.current === null) return;
    sharing.current = true;
    const at = format;
    setCapturing({ format: at, picks });
    let came: ShareSheetOutcome;
    try {
      came = await onShare(captured.current, at);
    } catch {
      // A share that throws is one that failed: the button takes the next tap.
      came = 'failed';
    } finally {
      sharing.current = false;
      setCapturing(undefined);
    }
    setAsked((was) => (was === 'share' ? undefined : was));
    if (came === 'failed') setFailures((count) => count + 1);
    else onClose();
  });
  // Ready once the image's card has settled in the format picked now, never in one picked before.
  const ready = copyOn && capturing === undefined && copySettled === format;
  useEffect(() => {
    if (!ready) return;
    if (asked === 'share') void share();
    if (asked === 'save') void save();
  }, [asked, ready]);

  const pick = (chosen: ShareSheetFormat) => {
    setFormat(chosen);
    setSaved(undefined);
    // The image's card settles anew in the format picked, even one it settled in before:
    // a tap waiting for it then takes the card of that format once it fits.
    setCopySettled(undefined);
    setPicks((count) => count + 1);
    onFormatChange(chosen);
  };

  /** The cards in the preview: the one shown, and the one picked while it settles. */
  const drawn: readonly ShareSheetFormat[] =
    shownFormat === undefined || shownFormat === format ? [format] : [shownFormat, format];

  /** The card of a format, this many points wide. */
  function cardIn(each: ShareSheetFormat, cardWidth: number, onSettled?: () => void) {
    if (each !== 'wallpaper') {
      return <ShareCard {...card} format={each} width={cardWidth} onSettled={onSettled} />;
    }
    if (body.kind !== 'word') return null;
    const screen = sizeOf(each);
    return (
      <WallpaperCard
        overline={card.content.overline}
        lemma={body.lemma}
        grammar={body.grammar}
        definition={body.definition}
        label={card.content.label}
        width={cardWidth}
        height={(screen.height * cardWidth) / screen.width}
        onSettled={onSettled}
      />
    );
  }

  const formats: readonly { format: ShareSheetFormat; label: string }[] = [
    { format: 'story', label: strings.share.story },
    { format: 'square', label: strings.share.square },
    ...(wallpaper === undefined
      ? []
      : [{ format: 'wallpaper' as const, label: strings.share.wallpaper.format }]),
  ];
  const edge = {
    borderWidth: shareSheet.frame.line,
    borderColor: withAlpha(colors.ink, shareSheet.frame.lineAlpha[colorScheme]),
  };
  // Where a note leaves the tiles too little room (the SE at the largest text), they scroll
  // beside a preview that stays whole at the top.
  const tilesHeight =
    formats.length * layout.tile.height + (formats.length - 1) * shareSheet.tile.gap;
  const tilesScroll = room !== undefined && tilesHeight > room;
  const titleRole = compact ? 'shareSheetTitleCompact' : 'shareSheetTitle';

  return (
    <View
      style={[styles.sheet, { gap: layout.gap, marginHorizontal: layout.side - space[5] }]}
      testID="share-sheet-body"
    >
      <Text
        {...roleTextSize(titleRole)}
        {...voice}
        accessibilityRole="header"
        style={[typeStyle(titleRole, tokens), { color: colors.ink }]}
      >
        {strings.share.title}
      </Text>
      <View style={styles.middle}>
        <SheetScrollView
          testID="share-sheet-content"
          style={styles.scroll}
          contentContainerStyle={tilesScroll ? styles.contentFromTop : styles.content}
          onLayout={({ nativeEvent }) => {
            setRoom(nativeEvent.layout.height);
          }}
        >
          <View style={styles.previewPlace}>
            <Animated.View
              testID="share-preview"
              style={[
                styles.preview,
                { borderRadius: shareSheet.frame.radius, backgroundColor: colors.background },
                frameStyle,
              ]}
            >
              {drawn.map((each) => {
                const settling = each !== shownFormat;
                const natural = sizeOf(each);
                return (
                  <View
                    key={each}
                    testID={`share-preview-${each}`}
                    style={[styles.drawn, settling && styles.settling]}
                    // Out of VoiceOver's way while the card it replaces is still shown.
                    {...(settling && shownFormat !== undefined && outOfVoiceOver)}
                  >
                    <FittedToFrame natural={natural.width} frameWidth={frameWidth}>
                      {cardIn(each, natural.width, () => {
                        setShownFormat(each);
                        onCardDrawn(true);
                      })}
                      {each === 'wallpaper' && lockScreenTexts !== undefined && (
                        <BrandFonts>
                          <LockScreen
                            texts={lockScreenTexts}
                            width={natural.width}
                            height={natural.height}
                          />
                        </BrandFonts>
                      )}
                    </FittedToFrame>
                  </View>
                );
              })}
              {/* The preview's edge, so a cream card stands off the sheet; the shared image has none. */}
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, edge, { borderRadius: shareSheet.frame.radius }]}
              />
            </Animated.View>
          </View>
          <View style={styles.tiles}>
            {formats.map(({ format: each, label }) => {
              const natural = sizeOf(each);
              const thumbHeight = each === 'square' ? layout.thumb.square : layout.thumb.height;
              const scale = thumbHeight / natural.height;
              const selected = each === format;
              return (
                <Pressable
                  key={each}
                  testID={`share-format-${each}`}
                  {...voice}
                  accessibilityRole="button"
                  accessibilityLabel={`${strings.share.format}: ${label}`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    if (!selected) pick(each);
                  }}
                  style={({ pressed }) => [
                    styles.tile,
                    layout.tile,
                    selected && { backgroundColor: colors.surface, borderColor: colors.ink },
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    {...outOfVoiceOver}
                    pointerEvents="none"
                    style={[
                      styles.thumb,
                      { width: natural.width * scale, height: thumbHeight },
                      { backgroundColor: colors.background },
                    ]}
                  >
                    <View style={[styles.scaled, { transform: [{ scale }] }]}>
                      {cardIn(each, natural.width)}
                    </View>
                    <View style={[StyleSheet.absoluteFill, styles.thumbEdge, edge]} />
                  </View>
                  <Text
                    {...roleTextSize('shareFormat')}
                    {...voice}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[typeStyle('shareFormat', tokens), { color: colors.ink }]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </SheetScrollView>
        {failures > 0 && <Toast key={failures} message={strings.share.captureFailed} />}
      </View>
      <Button
        testID="share-sheet-share"
        size="share"
        label={strings.share.share}
        oneLine
        busy={asked === 'share'}
        onPress={() => {
          setAsked((was) => was ?? 'share');
        }}
      />
      {photos !== undefined && (
        <SaveButton
          state={asked === 'save' ? 'saving' : outcome === 'saved' ? 'saved' : 'free'}
          onPress={() => {
            if (asked !== undefined) return;
            setSaved(undefined);
            setAsked('save');
          }}
        />
      )}
      {note !== undefined && (
        <Text
          testID="share-sheet-saved"
          {...roleTextSize('shareSheetNote')}
          {...voice}
          style={[styles.note, typeStyle('shareSheetNote', tokens), { color: colors.muted }]}
        >
          {note}
        </Text>
      )}
      {outcome === 'denied' && photos !== undefined && (
        <Button
          variant="neutral"
          testID="share-sheet-settings"
          label={strings.share.photos.openSettings}
          onPress={photos.onOpenSettings}
        />
      )}
      {/* The card the image is drawn from: at the image's size, off screen, out of VoiceOver's way. */}
      {copyOn && (
        <View
          ref={captured}
          testID="share-capture"
          collapsable={false}
          pointerEvents="none"
          {...outOfVoiceOver}
          style={styles.offScreen}
        >
          {/* Keyed by each pick, so a format picked mounts and settles afresh once no capture holds it. */}
          <View key={captureKey}>
            {cardIn(
              captureFormat,
              // The wallpaper at the screen's points: captured at its scale, the picture has the screen's pixels.
              captureFormat === 'wallpaper'
                ? sizeOf(captureFormat).width
                : shareImage[captureFormat].width / PixelRatio.get(),
              () => {
                setCopySettled(captureFormat);
              },
            )}
          </View>
        </View>
      )}
    </View>
  );
}

/** What hides a drawing from VoiceOver. */
const outOfVoiceOver = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * The preview's frame, `frame` big: it takes the shape of another format in
 * `shareSheet.morph`, at once under Reduce Motion, and follows its room at once.
 */
function useMorphingFrame(shown: ShareSheetFormat | undefined, { width, height }: ScreenSize) {
  const reduceMotion = useReduceMotion();
  const frameWidth = useSharedValue(width);
  const frameHeight = useSharedValue(height);
  const before = useRef(shown);
  useEffect(() => {
    const morphs = !reduceMotion && before.current !== undefined && before.current !== shown;
    before.current = shown;
    const timing = { duration: shareSheet.morph, reduceMotion: ReduceMotion.Never };
    frameWidth.value = morphs ? withTiming(width, timing) : width;
    frameHeight.value = morphs ? withTiming(height, timing) : height;
  }, [shown, width, height, reduceMotion, frameWidth, frameHeight]);
  const frameStyle = useAnimatedStyle(() => ({
    width: frameWidth.value,
    height: frameHeight.value,
  }));
  return { frameStyle, frameWidth };
}

/** A card laid out `natural` points wide, drawn to scale as wide as the frame, so it is never measured anew. */
function FittedToFrame({
  natural,
  frameWidth,
  children,
}: {
  natural: number;
  frameWidth: SharedValue<number>;
  children: ReactNode;
}) {
  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: frameWidth.value / natural }],
  }));
  return <Animated.View style={[styles.scaled, scaleStyle]}>{children}</Animated.View>;
}

/** «Зберегти» under the main button: plain quiet text, as the board draws it. */
function SaveButton({
  state,
  onPress,
}: {
  state: 'free' | 'saving' | 'saved';
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { strings, voice } = useEdition();
  const { photos } = strings.share;
  // A second tap would put the same picture in Photos twice.
  const disabled = state !== 'free';
  return (
    <Pressable
      testID="share-sheet-save"
      {...voice}
      accessibilityRole="button"
      accessibilityLabel={{ free: photos.save, saving: photos.saving, saved: photos.saved }[state]}
      accessibilityState={{ busy: state === 'saving', disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.save, pressed && styles.pressed]}
    >
      <Text
        {...roleTextSize('menuCancel')}
        {...voice}
        style={[typeStyle('menuCancel', tokens), { color: tokens.colors.muted }]}
      >
        {{ free: photos.saveShort, saving: photos.saving, saved: photos.savedShort }[state]}
      </Text>
    </Pressable>
  );
}

/**
 * A toast with a message alone, drawn like the undo toast, over the bottom of
 * the preview, for 4 s. VoiceOver announces it.
 */
function Toast({ message }: { message: string }) {
  const opacity = useSharedValue(0);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
    // A fade is already the calm form Reduce Motion asks for, so it runs either way, as the undo toast's does.
    opacity.value = withTiming(1, { duration: FADE_MS, reduceMotion: ReduceMotion.Never });
    const timer = setTimeout(() => {
      setShown(false);
    }, TOAST_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [message, opacity]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!shown) return null;
  return (
    <Animated.View testID="share-toast" style={[styles.toast, fadeStyle]}>
      <ToastFace message={message} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  middle: { flex: 1 },
  // Not `flex: 1`: with the sheet scroll's own `flexGrow: 0` it comes out with no height at all.
  scroll: { flexGrow: 1, flexBasis: 0 },
  // Scrolls only where the largest text leaves the tiles too little room.
  content: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: shareSheet.previewGap,
  },
  contentFromTop: { flexDirection: 'row', alignItems: 'flex-start', gap: shareSheet.previewGap },
  previewPlace: { flex: 1, alignItems: 'center' },
  preview: { overflow: 'hidden' },
  drawn: { position: 'absolute', top: 0, left: 0, opacity: 1 },
  // Laid out unseen over the shown card until it has settled at its size.
  settling: { opacity: 0 },
  scaled: { position: 'absolute', top: 0, left: 0, transformOrigin: 'left top' },
  tiles: { gap: shareSheet.tile.gap },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: shareSheet.tile.gap,
    borderRadius: shareSheet.tile.radius,
    borderWidth: shareSheet.tile.border,
    borderColor: 'transparent',
  },
  thumb: { overflow: 'hidden', borderRadius: shareSheet.tile.thumbRadius },
  thumbEdge: { borderRadius: shareSheet.tile.thumbRadius },
  pressed: { opacity: 0.6 },
  save: {
    minHeight: shareSheet.save.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { textAlign: 'center' },
  // Left of the screen: the card is never wider than its image in pixels.
  offScreen: {
    position: 'absolute',
    top: 0,
    left: -Math.max(shareImage.story.width, shareImage.square.width),
  },
  toast: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
