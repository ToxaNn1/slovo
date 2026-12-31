import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from 'react-native';

import { onPhotoStress, photoScrim, withAlpha, type PhotoScrim } from '../tokens';
import { PhotoTokens, useSchemeColors, useTokens } from './TokensProvider';

interface Size {
  readonly width: number;
  readonly height: number;
}

/** A Feed Background to draw: the photo, and how bright it gets (`brightest` in the Edition's tokens). */
export interface FeedPhoto {
  readonly source: ImageSourcePropType;
  readonly brightest: number;
}

/** The photo behind the Feed, the size it is drawn at, its scrims and the Stress mark's colour on it. */
interface LaidPhoto {
  readonly source: ImageSourcePropType;
  readonly size: Size;
  readonly scrim: PhotoScrim;
  readonly stress: string;
}

const FeedPhotoContext = createContext<LaidPhoto | undefined>(undefined);

/** Whether the screen stands over a Feed Background. */
export function useOnFeedPhoto(): boolean {
  return useContext(FeedPhotoContext) !== undefined;
}

/** The scrims over the Feed Background the screen stands over; undefined over none. */
export function useFeedPhotoScrim(): PhotoScrim | undefined {
  return useContext(FeedPhotoContext)?.scrim;
}

/** The colour of a Stress mark straight over the Feed Background; undefined over none. */
export function useFeedPhotoStress(): string | undefined {
  return useContext(FeedPhotoContext)?.stress;
}

/** The ground of a Feed's screen: the background, or none over a Feed Background. */
export function useFeedGround(): string {
  const { colors } = useTokens();
  return useOnFeedPhoto() ? 'transparent' : colors.background;
}

/**
 * The ground of a screen or a row of nothing but text: the background, or over
 * a Feed Background the scrim its text needs.
 */
export function useTextGround(): string {
  const { colors } = useTokens();
  const scrim = useFeedPhotoScrim();
  return scrim === undefined ? colors.background : withAlpha(colors.background, scrim.text);
}

/**
 * The ground of a Feed (CONTEXT.md, Feed Background): the reader's photo under
 * the whole screen, one still image the cards slide over, and everything on it
 * in the dark look. With no photo it draws the screen as it is. The tree keeps
 * one shape, so a choice never remounts the Feed.
 */
export function FeedGround({
  photo,
  barUnder = 0,
  children,
}: {
  photo: FeedPhoto | undefined;
  /** The height of the tab bar that lies over the photo and the screen keeps clear of. */
  barUnder?: number;
  children: ReactNode;
}) {
  const dark = useSchemeColors('dark');
  const window = useWindowDimensions();
  // The window's size until the layout, so the photo is in the first frame.
  const [laid, setLaid] = useState<Size>();
  const width = laid?.width ?? window.width;
  const height = laid?.height ?? window.height;
  const source = photo?.source;
  const brightest = photo?.brightest;
  const value = useMemo(
    () =>
      source === undefined || brightest === undefined
        ? undefined
        : {
            source,
            size: { width, height },
            scrim: photoScrim(dark, brightest),
            stress: onPhotoStress(dark, brightest),
          },
    [source, brightest, dark, width, height],
  );
  return (
    <View
      testID="feed-ground"
      style={[
        styles.fill,
        photo !== undefined && { backgroundColor: dark.background, paddingBottom: barUnder },
      ]}
      onLayout={({ nativeEvent: { layout } }) => {
        setLaid((now) =>
          now?.width === layout.width && now.height === layout.height
            ? now
            : { width: layout.width, height: layout.height },
        );
      }}
    >
      <FeedPhotoContext value={value}>
        {value !== undefined && <FeedPhotoCopy testID="feed-photo" />}
        <PhotoTokens brightest={brightest}>{children}</PhotoTokens>
      </FeedPhotoContext>
    </View>
  );
}

/**
 * The photo under its still scrim, filling its parent from the Feed's top left
 * corner at the size of the whole Feed: a part that covers the cards, such as
 * the header, draws it again and cuts it to itself, so the photo runs on
 * through it. VoiceOver skips it.
 */
export function FeedPhotoCopy({ testID, text = false }: { testID?: string; text?: boolean }) {
  const photo = useContext(FeedPhotoContext);
  const { background } = useSchemeColors('dark');
  if (photo === undefined) return null;
  const { still, text: textScrim } = photo.scrim;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.photo, { backgroundColor: background }]}
    >
      <Image
        testID={testID === undefined ? undefined : `${testID}-image`}
        source={photo.source}
        resizeMode="cover"
        // Android fades an image in by itself, which would flash the ground.
        fadeDuration={0}
        accessibilityIgnoresInvertColors
        style={photo.size}
      />
      <View style={[styles.scrim, { backgroundColor: withAlpha(background, still) }]} />
      {text && (
        <View style={[styles.scrim, { backgroundColor: withAlpha(background, textScrim) }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  photo: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  scrim: { ...StyleSheet.absoluteFill },
});
