'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  PixelRatio,
  ScrollView,
  StyleSheet,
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

import { BottomSheet } from '../primitives/BottomSheet';
import { useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { SHARE_CARD, ShareCard, type ShareCardProps } from './ShareCard';
import { SheetTitle } from '../primitives/SheetParts';
import { ToastFace } from '../primitives/UndoToast';
import {
  type ShareCardFormat,
  shareImage,
  sharePreviewHeightShare,
  space,
  withAlpha,
} from '../tokens';
import { useTokens } from '../providers/TokensProvider';

/** How long the toast stays, as the undo toast does. */
const TOAST_MS = 4000;
/** The toast's fade in, as the undo toast's. */
const FADE_MS = 200;

/** What sharing came to, as the shell reports it. */
export type ShareSheetOutcome = 'closed' | 'failed';

/**
 * The share sheet: the title, a live preview of the Share Card, the format
 * control (Story / Square), which switches the preview at once, and
 * «Поділитися», which hands the shell the card laid out off screen at the size
 * of its format's image (`shareImage`, in points at the screen's scale) to
 * capture and share. It opens in `initialFormat` and reports each format the
 * reader picks, so the shell can open it in the last one. Once the system share
 * sheet closes, shared or cancelled, the sheet closes too; when sharing fails,
 * a short toast says so and the sheet stays open to try again. A tap on the
 * scrim, a drag down or VoiceOver's escape closes it without sharing. Needs a
 * `SafeAreaProvider` above it.
 */
export function ShareSheet({
  visible,
  initialFormat,
  onFormatChange,
  onShare,
  onClose,
  ...card
}: ShareCardProps & {
  visible: boolean;
  /** The format the sheet opens in. */
  initialFormat: ShareCardFormat;
  onFormatChange: (format: ShareCardFormat) => void;
  /** Captures the card in the view, drawn in the format, and shares it; resolves once sharing is over. */
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="share-sheet">
      <ShareSheetContent
        card={card}
        initialFormat={initialFormat}
        onFormatChange={onFormatChange}
        onShare={onShare}
        onClose={onClose}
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
}: {
  card: ShareCardProps;
  initialFormat: ShareCardFormat;
  onFormatChange: (format: ShareCardFormat) => void;
  onShare: (cardView: HostInstance, format: ShareCardFormat) => Promise<ShareSheetOutcome>;
  onClose: () => void;
}) {
  const { radii, colors } = useTokens();
  const { strings } = useEdition();
  const { width, height } = useWindowDimensions();
  const captured = useRef<HostInstance>(null);
  const sharing = useRef(false);
  // Each failure shows a toast of its own.
  const [failures, setFailures] = useState(0);
  const [format, setFormat] = useState(initialFormat);
  const size = SHARE_CARD[format];
  // The scroll's height and its content's, to tell when the sheet's own limit cuts the preview
  // (the Story on the SE, app pass 07.12): the preview then shrinks to the room the scroll had.
  const [box, setBox] = useState({ layout: 0, content: 0 });
  const [room, setRoom] = useState<number | undefined>(undefined);
  if (box.layout > 0 && box.content > box.layout + 1 && room !== box.layout) setRoom(box.layout);
  const scaleOf = (each: ShareCardFormat) => {
    const { width: cardWidth, height: cardHeight } = SHARE_CARD[each];
    return Math.min(
      1,
      (width - 2 * space[5]) / cardWidth,
      (height * sharePreviewHeightShare) / cardHeight,
      room === undefined ? 1 : (room - space[4]) / cardHeight,
    );
  };
  const scale = scaleOf(format);
  // Both formats take the same height, so switching moves neither the sheet nor the control.
  const previewHeight = Math.max(
    SHARE_CARD.story.height * scaleOf('story'),
    SHARE_CARD.square.height * scaleOf('square'),
  );

  async function share() {
    if (sharing.current || captured.current === null) return;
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
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        bounces={false}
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
            <ShareCard {...card} format={format} width={size.width * scale} />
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
      </ScrollView>
      {/* Under the preview, so it stays put under the thumb when the preview changes its height. */}
      <SegmentedControl
        accessibilityLabel={strings.share.format}
        segments={[
          { value: 'story', label: strings.share.story, testID: 'share-format-story' },
          { value: 'square', label: strings.share.square, testID: 'share-format-square' },
        ]}
        selected={format}
        onSelect={(chosen) => {
          setFormat(chosen);
          onFormatChange(chosen);
        }}
      />
      <Button
        testID="share-sheet-share"
        label={strings.share.share}
        onPress={() => {
          void share();
        }}
      />
      {/* The card the image is drawn from: at the image's size, off screen, out of VoiceOver's way. */}
      <View
        ref={captured}
        collapsable={false}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.offScreen}
      >
        <ShareCard {...card} format={format} width={shareImage[format].width / PixelRatio.get()} />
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
