import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { shareImage } from '../tokens';

/** What hides a drawing from VoiceOver. */
export const outOfVoiceOver = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * The card a picture is taken of, drawn off screen in a format. Give `take`
 * once a picture is wanted: it runs once, with the view to capture, as soon as
 * the card has settled in the format of that moment, and the card stays in that
 * format until it is over, though `format` changes. Drop `take` by the time it
 * is over, and give it again for the next picture. `take` never rejects.
 */
export function CardPicture<Format extends string>({
  format,
  draw,
  take,
}: {
  format: Format;
  /** The card in a format at its picture's size; it calls `onSettled` once it may be captured. */
  draw: (format: Format, onSettled: () => void) => ReactNode;
  take: ((view: HostInstance, format: Format) => Promise<void>) | undefined;
}) {
  const view = useRef<HostInstance>(null);
  /** The format of the picture being taken. */
  const [taking, setTaking] = useState<Format>();
  const drawn = taking ?? format;
  return (
    <View
      ref={view}
      testID="share-capture"
      collapsable={false}
      pointerEvents="none"
      {...outOfVoiceOver}
      style={styles.offScreen}
    >
      {/* Keyed by the format, so each one drawn settles afresh. */}
      <SettlingCard
        key={drawn}
        draw={(onSettled) => draw(drawn, onSettled)}
        wanted={take !== undefined}
        onReady={() => {
          if (view.current === null || take === undefined) return;
          setTaking(drawn);
          void take(view.current, drawn).then(() => {
            setTaking(undefined);
          });
        }}
      />
    </View>
  );
}

/** A card that says once it has settled and its picture is wanted. */
function SettlingCard({
  draw,
  wanted,
  onReady,
}: {
  draw: (onSettled: () => void) => ReactNode;
  wanted: boolean;
  onReady: () => void;
}) {
  const [settled, setSettled] = useState(false);
  const ready = settled && wanted;
  const tell = useEffectEvent(onReady);
  useEffect(() => {
    if (ready) tell();
  }, [ready]);
  return draw(() => {
    setSettled(true);
  });
}

const styles = StyleSheet.create({
  // Left of the screen: the card is never wider than its image in pixels.
  offScreen: {
    position: 'absolute',
    top: 0,
    left: -Math.max(shareImage.story.width, shareImage.square.width),
  },
});
