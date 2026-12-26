'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useRef, useState } from 'react';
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

/** What sharing came to, as the shell reports it. */
export type ShareSheetOutcome = 'closed' | 'failed';

/** A format of the sheet: a Share Card's, or the wallpaper of a Word. */
export type ShareSheetFormat = ShareCardFormat | 'wallpaper';

/** What saving the wallpaper to Photos came to, as the shell reports it. */
export type WallpaperSaveOutcome = 'saved' | 'denied' | 'failed';

/** The wallpaper the sheet offers for a Word, where the phone can save it to Photos. */
export interface ShareSheetWallpaper {
  /** This phone's screen in points: the picture is drawn at its size and saved at its pixels. */
  screen: ScreenSize;
  /** Captures the wallpaper in the view and saves it to Photos; resolves once saving is over. */
  onSave: (wallpaperView: HostInstance) => Promise<WallpaperSaveOutcome>;
  /** Opens SLOVO's page in the system settings, where the reader allows Photos. */
  onOpenSettings: () => void;
}

/** Where saving the wallpaper stands. */
type Saving = 'idle' | 'saving' | WallpaperSaveOutcome;

/**
 * The share sheet: the title, a live preview of the Share Card, the format
 * control (Story / Square), which switches the preview at once, and
 * «Поділитися», which hands the shell the card laid out off screen at the size
 * of its format's image (`shareImage`, in points at the screen's scale) to
 * capture and share. It opens in `initialFormat` and reports each format the
 * reader picks, so the shell can open it in the last one. Once the system share
 * sheet closes, shared or cancelled, the sheet closes too; when sharing fails,
 * a short toast says so and the sheet stays open to try again. With
 * `wallpaper`, a Word's card adds a third format, «Шпалери» (mock-up 7.3): the
 * Word drawn at this phone's screen, saved to Photos by its own button, with
 * one line under it on what saving came to; a denied save adds a button to the
 * system settings. Any other card opens a wallpaper format as the Story. A tap on the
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
  wallpaper,
  ...card
}: ShareCardProps & {
  visible: boolean;
  /** The format the sheet opens in. */
  initialFormat: ShareSheetFormat;
  onFormatChange: (format: ShareSheetFormat) => void;
  /** Captures the card in the view, drawn in the format, and shares it; resolves once sharing is over. */
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
  /** The wallpaper format, offered for a Word's card; undefined where the phone cannot save to Photos. */
  wallpaper?: ShareSheetWallpaper | undefined;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="share-sheet">
      <ShareSheetContent
        card={card}
        initialFormat={initialFormat}
        onFormatChange={onFormatChange}
        onShare={onShare}
        onClose={onClose}
        wallpaper={wallpaper}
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
  wallpaper: offered,
}: {
  card: ShareCardProps;
  initialFormat: ShareSheetFormat;
  onFormatChange: (format: ShareSheetFormat) => void;
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
  wallpaper: ShareSheetWallpaper | undefined;
}) {
  const tokens = useTokens();
  const { radii, colors } = tokens;
  const { strings, voice } = useEdition();
  const { body } = card.content;
  // Only a Word has a wallpaper.
  const wallpaper = body.kind === 'word' ? offered : undefined;
  const { width, height } = useWindowDimensions();
  const captured = useRef<HostInstance>(null);
  const sharing = useRef(false);
  // Each failure shows a toast of its own.
  const [failures, setFailures] = useState(0);
  const [format, setFormat] = useState<ShareSheetFormat>(
    initialFormat === 'wallpaper' && wallpaper === undefined ? 'story' : initialFormat,
  );
  const [saving, setSaving] = useState<Saving>('idle');
  const savingNow = useRef(false);
  const sizeOf = (each: ShareSheetFormat) =>
    each === 'wallpaper' ? (wallpaper?.screen ?? SHARE_CARD.story) : SHARE_CARD[each];
  const size = sizeOf(format);
  // The scroll's height and its content's, to tell when the sheet's own limit cuts the preview
  // (the Story on the SE, app pass 07.12): the preview then shrinks to the room the scroll had.
  const [box, setBox] = useState({ layout: 0, content: 0 });
  const [room, setRoom] = useState<number | undefined>(undefined);
  if (box.layout > 0 && box.content > box.layout + 1 && room !== box.layout) setRoom(box.layout);
  const scaleOf = (each: ShareSheetFormat) => {
    const { width: cardWidth, height: cardHeight } = sizeOf(each);
    return Math.min(
      1,
      (width - 2 * space[5]) / cardWidth,
      (height * sharePreviewHeightShare) / cardHeight,
      room === undefined ? 1 : (room - space[4]) / cardHeight,
    );
  };
  const scale = scaleOf(format);
  // All formats take the same height, so switching moves neither the sheet nor the control.
  const previewHeight = Math.max(
    SHARE_CARD.story.height * scaleOf('story'),
    SHARE_CARD.square.height * scaleOf('square'),
    wallpaper === undefined ? 0 : wallpaper.screen.height * scaleOf('wallpaper'),
  );

  async function save(chosen: ShareSheetWallpaper) {
    if (savingNow.current || captured.current === null) return;
    savingNow.current = true;
    setSaving('saving');
    let outcome: WallpaperSaveOutcome;
    try {
      outcome = await chosen.onSave(captured.current);
    } catch {
      outcome = 'failed';
    } finally {
      savingNow.current = false;
    }
    setSaving(outcome);
    AccessibilityInfo.announceForAccessibility(strings.share.wallpaper[outcome]);
  }

  async function share() {
    if (format === 'wallpaper' || sharing.current || captured.current === null) return;
    sharing.current = true;
    let outcome: Awaited<ReturnType<typeof onShare>> | 'failed';
    try {
      outcome = await onShare(captured.current, format);
    } catch {
      // A share that throws is one that failed: the button takes the next tap.
      outcome = 'failed';
    } finally {
      sharing.current = false;
    }
    if (outcome === 'failed') setFailures((count) => count + 1);
    else onClose();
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
            {format === 'wallpaper' && body.kind === 'word' ? (
              <WallpaperCard
                lemma={body.lemma}
                grammar={body.grammar}
                definition={body.definition}
                label={card.content.label}
                width={size.width * scale}
                height={size.height * scale}
              />
            ) : (
              format !== 'wallpaper' && (
                <ShareCard {...card} format={format} width={size.width * scale} />
              )
            )}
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
          setSaving('idle');
          onFormatChange(chosen);
        }}
      />
      {format === 'wallpaper' && wallpaper !== undefined ? (
        <>
          <Button
            testID="share-sheet-save"
            label={
              saving === 'saving' ? strings.share.wallpaper.saving : strings.share.wallpaper.save
            }
            busy={saving === 'saving'}
            onPress={() => {
              void save(wallpaper);
            }}
          />
          {saving !== 'idle' && saving !== 'saving' && (
            <Text
              testID="share-sheet-saved"
              {...roleTextSize('shareSheetNote')}
              {...voice}
              style={[typeStyle('shareSheetNote', tokens), { color: colors.muted }]}
            >
              {strings.share.wallpaper[saving]}
            </Text>
          )}
          {saving === 'denied' && (
            <Button
              variant="neutral"
              testID="share-sheet-settings"
              label={strings.share.wallpaper.openSettings}
              onPress={wallpaper.onOpenSettings}
            />
          )}
        </>
      ) : (
        <Button
          testID="share-sheet-share"
          label={strings.share.share}
          onPress={() => {
            void share();
          }}
        />
      )}
      {/* The card the image is drawn from: at the image's size, off screen, out of VoiceOver's way. */}
      <View
        ref={captured}
        collapsable={false}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.offScreen}
      >
        {format === 'wallpaper' && body.kind === 'word' ? (
          // At the screen's points: captured at its scale, the picture has the screen's pixels.
          <WallpaperCard
            lemma={body.lemma}
            grammar={body.grammar}
            definition={body.definition}
            label={card.content.label}
            width={size.width}
            height={size.height}
          />
        ) : (
          format !== 'wallpaper' && (
            <ShareCard
              {...card}
              format={format}
              width={shareImage[format].width / PixelRatio.get()}
            />
          )
        )}
      </View>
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
  // Left of the screen: the card is never wider than its image in pixels.
  offScreen: {
    position: 'absolute',
    top: 0,
    left: -Math.max(shareImage.story.width, shareImage.square.width),
  },
  toast: { position: 'absolute', left: space[3], right: space[3], bottom: space[3] },
});
