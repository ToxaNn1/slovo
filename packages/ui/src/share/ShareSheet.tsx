'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  PixelRatio,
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
} from 'react-native-reanimated';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { SLIDE_IN } from '../primitives/BottomSheetMotion';
import { FeedPage } from '../primitives/FeedPage';
import { REDUCED_FADE } from '../primitives/timing';
import { useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { SHARE_CARD, ShareCard, type ShareCardProps } from './ShareCard';
import { SheetTitle } from '../primitives/SheetParts';
import { ToastFace } from '../primitives/UndoToast';
import {
  roleTextSize,
  type ShareCardFormat,
  shareImage,
  sharePreviewHeightShare,
  space,
  typeStyle,
  withAlpha,
} from '../tokens';
import { type ScreenSize, WallpaperCard } from './WallpaperCard';
import { useTokens } from '../providers/TokensProvider';

/** How long the toast stays, as the undo toast does. */
const TOAST_MS = 4000;
/** The toast's fade in, as the undo toast's. */
const FADE_MS = 200;

/**
 * The room the preview found on this phone, kept for the app's session: the
 * next sheet opens at it, so its preview never shrinks after it shows.
 */
const sessionRoom: { value: number | undefined } = { value: undefined };

/** What sharing came to, as the shell reports it. */
export type ShareSheetOutcome = 'closed' | 'failed';

/** A format of the sheet: a Share Card's, or the wallpaper of a Word. */
export type ShareSheetFormat = ShareCardFormat | 'wallpaper';

/** What saving the picture to Photos came to, as the shell reports it. */
export type PhotosSaveOutcome = 'saved' | 'denied' | 'failed';

/** Saving to Photos, where the phone can. */
export interface ShareSheetPhotos {
  /**
   * This phone's screen in points, where a Word also comes as a wallpaper: the
   * picture is drawn at its size and saved at its pixels.
   */
  wallpaper: ScreenSize | undefined;
  /** Captures the picture in the view, drawn in the format, and saves it to Photos; resolves once saving is over. */
  onSave: (view: HostInstance, format: ShareSheetFormat) => Promise<PhotosSaveOutcome>;
  /** Opens SLOVO's page in the system settings, where the reader allows Photos. */
  onOpenSettings: () => void;
}

/**
 * The share sheet: the title, a live preview of the Share Card, the format
 * control (Story / Square), which switches the preview at once, and
 * «Поділитися», which hands the shell the card laid out off screen at the size
 * of its format's image (`shareImage`, in points at the screen's scale) to
 * capture and share. It opens in `initialFormat` and reports each format the
 * reader picks, so the shell can open it in the last one. Once the system share
 * sheet closes, shared or cancelled, the sheet closes too; when sharing fails,
 * a short toast says so and the sheet stays open to try again. With `photos`,
 * «Зберегти» stands beside «Поділитися», saves the same image to Photos and
 * then says «Збережено»; a save that came to nothing says why in one line under
 * them, a denied one with a button to the system settings. With its
 * `wallpaper`, a Word's card adds a third format, «Шпалери» (mock-up 7.3): the
 * Word drawn at this phone's screen, which is only saved. Any other card opens
 * a wallpaper format as the Story. The preview
 * shows a card only once it has settled at its size, and keeps the card of
 * the format it showed until the one picked has settled. The card the image
 * is drawn from comes once the sheet has slid in, its Mascot held still;
 * «Поділитися», like the button that saves, waits from the tap for that card
 * and takes no second tap until sharing or saving is over. A tap on the
 * scrim, a drag down on its top or its preview (QA 10.12) or VoiceOver's
 * escape closes it without sharing. Needs a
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
  /** Captures the card in the view, drawn in the format, and shares it; resolves once sharing is over. */
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
  /** Saving to Photos; undefined where the phone cannot. */
  photos?: ShareSheetPhotos | undefined;
}) {
  /** Whether the preview shows its card: the sheet slides in with it, not while it is still drawn. */
  const [cardDrawn, setCardDrawn] = useState(false);
  return (
    <BottomSheet visible={visible} ready={cardDrawn} onClose={onClose} testID="share-sheet">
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
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
  photos: ShareSheetPhotos | undefined;
  /** Whether a card of the preview is drawn, so the sheet may slide in; false as the content goes. */
  onCardDrawn: (drawn: boolean) => void;
}) {
  const tokens = useTokens();
  const { radii, colors } = tokens;
  const { strings, voice } = useEdition();
  const { body } = card.content;
  // Only a Word has a wallpaper.
  const wallpaper = body.kind === 'word' ? photos?.wallpaper : undefined;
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
  const sizeOf = (each: ShareSheetFormat) =>
    each === 'wallpaper' ? (wallpaper ?? SHARE_CARD.story) : SHARE_CARD[each];
  /** The format whose card the preview shows: none until the first has settled. */
  const [shownFormat, setShownFormat] = useState<ShareSheetFormat>();
  const boxFormat = shownFormat ?? format;
  const size = sizeOf(boxFormat);
  /** Whether the card the image is drawn from is on: once the sheet has slid in. */
  const [copyOn, setCopyOn] = useState(false);
  /** The format the image's card has settled in, and the one it is ready to share in. */
  const [copySettled, setCopySettled] = useState<ShareSheetFormat>();
  const [copyReady, setCopyReady] = useState<ShareSheetFormat>();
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
  // The scroll's height and its content's, to tell when the sheet's own limit cuts the preview
  // (the Story on the SE, app pass 07.12): the preview then shrinks to the room the scroll had.
  const [box, setBox] = useState({ layout: 0, content: 0 });
  const [room, setRoom] = useState<number | undefined>(sessionRoom.value);
  if (box.layout > 0 && box.content > box.layout + 1 && room !== box.layout) {
    sessionRoom.value = box.layout;
    setRoom(box.layout);
  }
  const scaleOf = (each: ShareSheetFormat) => {
    const { width: cardWidth, height: cardHeight } = sizeOf(each);
    return Math.min(
      1,
      (width - 2 * space[5]) / cardWidth,
      (height * sharePreviewHeightShare) / cardHeight,
      room === undefined ? 1 : (room - space[4]) / cardHeight,
    );
  };
  const scale = scaleOf(boxFormat);
  // All formats take the same height, so switching moves neither the sheet nor the control.
  const previewHeight = Math.max(
    SHARE_CARD.story.height * scaleOf('story'),
    SHARE_CARD.square.height * scaleOf('square'),
    wallpaper === undefined ? 0 : wallpaper.height * scaleOf('wallpaper'),
  );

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
  // Under Reduce Motion the Mascot fades in as it mounts: the image waits for the fade.
  useEffect(() => {
    if (copySettled === undefined) return;
    const faded = setTimeout(() => {
      setCopyReady(copySettled);
    }, REDUCED_FADE.duration);
    return () => {
      clearTimeout(faded);
    };
  }, [copySettled]);

  /** What saving came to, in one line: a wallpaper's also says how to set it. */
  const outcomeText = (came: PhotosSaveOutcome) =>
    came === 'saved' && format === 'wallpaper'
      ? strings.share.wallpaper.saved
      : strings.share.photos[came];
  // A saved card needs no line: its button says so, and the preview keeps its size.
  const note =
    outcome === undefined || (outcome === 'saved' && format !== 'wallpaper')
      ? undefined
      : outcomeText(outcome);
  const askToSave = () => {
    if (asked !== undefined) return;
    setSaved(undefined);
    setAsked('save');
  };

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
    AccessibilityInfo.announceForAccessibility(outcomeText(came));
  });

  const share = useEffectEvent(async () => {
    if (format === 'wallpaper' || sharing.current || captured.current === null) return;
    sharing.current = true;
    const at = format;
    setCapturing({ format: at, picks });
    let came: Awaited<ReturnType<typeof onShare>> | 'failed';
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
  const ready = copyOn && capturing === undefined && copyReady === format;
  useEffect(() => {
    if (!ready) return;
    if (asked === 'share') void share();
    if (asked === 'save') void save();
  }, [asked, ready]);

  /** The cards in the preview: the one shown, and the one picked while it settles. */
  const drawn: readonly ShareSheetFormat[] =
    shownFormat === undefined || shownFormat === format ? [format] : [shownFormat, format];

  /** The card of a format, this many points wide. */
  function cardIn(each: ShareSheetFormat, cardWidth: number, onSettled: () => void) {
    if (each !== 'wallpaper') {
      return <ShareCard {...card} format={each} width={cardWidth} onSettled={onSettled} />;
    }
    if (body.kind !== 'word') return null;
    const { width: screenWidth, height: screenHeight } = sizeOf(each);
    return (
      <WallpaperCard
        lemma={body.lemma}
        grammar={body.grammar}
        definition={body.definition}
        label={card.content.label}
        width={cardWidth}
        height={(screenHeight * cardWidth) / screenWidth}
        onSettled={onSettled}
      />
    );
  }

  return (
    <>
      {/* Above the scroll, which clips: the turned title rises past its own box. */}
      <SheetTitle>{strings.share.title}</SheetTitle>
      <SheetScrollView
        testID="share-sheet-content"
        style={styles.scroll}
        contentContainerStyle={styles.content}
        onLayout={({ nativeEvent }) => {
          const { height: layout } = nativeEvent.layout;
          setBox((was) => (was.layout === layout ? was : { ...was, layout }));
        }}
        onContentSizeChange={(_, content) => {
          setBox((was) => (was.content === content ? was : { ...was, content }));
        }}
      >
        <View style={[styles.previewPlace, { height: previewHeight }]}>
          <View
            testID="share-preview"
            style={[
              styles.preview,
              {
                width: size.width * scale,
                height: size.height * scale,
                borderRadius: radii.chip,
              },
            ]}
          >
            {drawn.map((each) => {
              const settling = each !== shownFormat;
              const onSettled = () => {
                setShownFormat(each);
                onCardDrawn(true);
              };
              return (
                <View
                  key={each}
                  testID={`share-preview-${each}`}
                  style={settling ? styles.settling : styles.settled}
                  // Out of VoiceOver's way while the card it replaces is still shown.
                  {...(settling &&
                    shownFormat !== undefined && {
                      accessibilityElementsHidden: true,
                      importantForAccessibility: 'no-hide-descendants' as const,
                    })}
                >
                  {cardIn(each, sizeOf(each).width * scaleOf(each), onSettled)}
                </View>
              );
            })}
            {/* The preview's edge, so a cream card stands off the cream sheet; the shared image has none. */}
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: radii.chip,
                  borderWidth: 1.5,
                  borderColor: withAlpha(colors.ink, 0.18),
                },
              ]}
            />
            {failures > 0 && <Toast key={failures} message={strings.share.captureFailed} />}
          </View>
        </View>
      </SheetScrollView>
      {/* Under the preview, so it stays put under the thumb when the preview changes its height. */}
      <SegmentedControl
        accessibilityLabel={strings.share.format}
        segments={[
          { value: 'story', label: strings.share.story, testID: 'share-format-story' },
          { value: 'square', label: strings.share.square, testID: 'share-format-square' },
          ...(wallpaper === undefined
            ? []
            : [
                {
                  value: 'wallpaper' as const,
                  label: strings.share.wallpaper.format,
                  testID: 'share-format-wallpaper',
                },
              ]),
        ]}
        selected={format}
        onSelect={(chosen) => {
          setFormat(chosen);
          setSaved(undefined);
          // The image's card settles anew in the format picked, even one it settled in before:
          // a tap waiting for it then takes the card of that format once it fits.
          setCopySettled(undefined);
          setCopyReady(undefined);
          setPicks((count) => count + 1);
          // A tap still waiting for its card is not one on the other format's button.
          if ((chosen === 'wallpaper') !== (format === 'wallpaper')) setAsked(undefined);
          onFormatChange(chosen);
        }}
      />
      {format === 'wallpaper' && photos !== undefined ? (
        <Button
          testID="share-sheet-save"
          label={asked === 'save' ? strings.share.photos.saving : strings.share.photos.save}
          busy={asked === 'save'}
          onPress={askToSave}
        />
      ) : (
        // One row, so the sheet is as tall as with the wallpaper's one button.
        <View style={styles.buttons}>
          <View style={styles.shareButton}>
            <Button
              testID="share-sheet-share"
              label={strings.share.share}
              oneLine
              busy={asked === 'share'}
              onPress={() => {
                setAsked((was) => was ?? 'share');
              }}
            />
          </View>
          {photos !== undefined && (
            <View style={styles.saveButton}>
              <Button
                testID="share-sheet-save"
                variant="neutral"
                label={
                  outcome === 'saved'
                    ? strings.share.photos.savedShort
                    : strings.share.photos.saveShort
                }
                accessibilityLabel={
                  outcome === 'saved' ? strings.share.photos.saved : strings.share.photos.save
                }
                oneLine
                // A second tap would put the same picture in Photos twice.
                disabled={asked === 'save' || outcome === 'saved'}
                onPress={askToSave}
              />
            </View>
          )}
        </View>
      )}
      {note !== undefined && (
        <Text
          testID="share-sheet-saved"
          {...roleTextSize('shareSheetNote')}
          {...voice}
          style={[typeStyle('shareSheetNote', tokens), { color: colors.muted }]}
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
      {/* The card the image is drawn from: at the image's size, off screen, out of VoiceOver's
          way, with its Mascot held still, as a page off screen holds it, so no pose is caught mid-move. */}
      {copyOn && (
        <View
          ref={captured}
          testID="share-capture"
          collapsable={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.offScreen}
        >
          {/* Keyed by each pick, so a format picked mounts and settles afresh once no capture holds it. */}
          <FeedPage key={captureKey} page={{ phase: 'waiting' }}>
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
          </FeedPage>
        </View>
      )}
    </>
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
  // Shrinks to scroll when the largest text sizes leave too little room.
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: space[4], paddingBottom: space[4] },
  previewPlace: { justifyContent: 'center' },
  preview: { alignSelf: 'center', overflow: 'hidden' },
  settled: { opacity: 1 },
  // Laid out unseen over the shown card until it has settled at its size.
  settling: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  buttons: { flexDirection: 'row', gap: space[3] },
  // The labels' own widths, so both keep one size of type on the narrowest phone.
  shareButton: { flex: 6 },
  saveButton: { flex: 5 },
  // Left of the screen: the card is never wider than its image in pixels.
  offScreen: {
    position: 'absolute',
    top: 0,
    left: -Math.max(shareImage.story.width, shareImage.square.width),
  },
  toast: { position: 'absolute', left: space[3], right: space[3], bottom: space[3] },
});
