import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PixelRatio, StyleSheet, View, type HostInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import {
  useFeedPhotoScrim,
  useOnFeedPhoto,
  useTextGround,
} from '../providers/FeedBackgroundProvider';
import { useTokens } from '../providers/TokensProvider';
import { feedBackgroundScrim } from '../tokens';
import { scrimBands, type ScrimHole } from './scrim-bands';

type Report = (
  owner: string,
  view: HostInstance | null,
  room: { readonly from: number; readonly to: number } | undefined,
) => void;

const ScrimHoleContext = createContext<Report | undefined>(undefined);

/**
 * Tells the page the empty room under a text: from `from` to `to` of `view`,
 * or none, which closes only the hole `owner` opened. Undefined off a page
 * over a Feed Background.
 */
export function useScrimHole(): Report | undefined {
  return useContext(ScrimHoleContext);
}

/**
 * A page of a Feed, `testID`, `top` clear above its content. Over a Feed
 * Background the scrim its texts need lies under the whole page and moves with
 * it; it opens only over the empty room its card reports (`useScrimHole`).
 */
export function FeedPageGround({
  testID,
  top = 0,
  children,
}: {
  testID: string;
  top?: number;
  children: ReactNode;
}) {
  const onPhoto = useOnFeedPhoto();
  const page = useRef<HostInstance>(null);
  const [open, setOpen] = useState<{ readonly owner: string; readonly hole: ScrimHole }>();
  const report = useCallback<Report>((owner, view, room) => {
    if (room === undefined || view === null || page.current === null) {
      setOpen((now) => (now?.owner === owner ? undefined : now));
      return;
    }
    // By layout, so a card on its way or tilted counts where it rests.
    view.measureLayout(page.current, (_left, y) => {
      setOpen({ owner, hole: { top: y + room.from, bottom: y + room.to } });
    });
  }, []);
  return (
    <View ref={page} testID={testID} style={[styles.page, { paddingTop: top }]}>
      {onPhoto && <PageScrim testID={`${testID}-scrim`} hole={open?.hole} />}
      <ScrimHoleContext value={onPhoto ? report : undefined}>{children}</ScrimHoleContext>
    </View>
  );
}

function PageScrim({ testID, hole }: { testID: string; hole: ScrimHole | undefined }) {
  const backgroundColor = useTextGround();
  const { fade } = feedBackgroundScrim;
  const bands = useMemo(
    () => scrimBands(hole, fade, (at) => PixelRatio.roundToNearestPixel(at)),
    [hole, fade],
  );
  if (bands === undefined)
    return (
      <View
        testID={testID}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor }]}
      />
    );
  return (
    <View testID={testID} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.band, { top: 0, height: bands.out, backgroundColor }]} />
      <ScrimEdge top={bands.out} from={1} />
      <ScrimEdge top={bands.in} from={0} />
      <View style={[styles.band, { top: bands.in + fade, bottom: 0, backgroundColor }]} />
    </View>
  );
}

/** One edge of the hole: the scrim `from` 1 to nothing downwards, or the other way. */
function ScrimEdge({ top, from }: { top: number; from: 0 | 1 }) {
  const gradient = useId();
  const { colors } = useTokens();
  const text = useFeedPhotoScrim()?.text ?? 0;
  const { fade } = feedBackgroundScrim;
  return (
    <Svg width="100%" height={fade} style={[styles.band, { top }]}>
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.background} stopOpacity={from * text} />
          <Stop offset="1" stopColor={colors.background} stopOpacity={(1 - from) * text} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  band: { position: 'absolute', left: 0, right: 0 },
});
