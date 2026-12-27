import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';

const OverScreenContext = createContext<((owner: string, node: ReactNode) => void) | undefined>(
  undefined,
);

/**
 * The layer over every screen and the tab bar, for what a screen draws to the
 * window's edge without a modal, as the answer panel: the screen under it
 * still scrolls, and VoiceOver still reads it.
 */
export function OverScreenProvider({ children }: { children: ReactNode }) {
  const [over, setOver] = useState<readonly { owner: string; node: ReactNode }[]>([]);
  const draw = useCallback((owner: string, node: ReactNode) => {
    setOver((all) => {
      const others = all.filter((one) => one.owner !== owner);
      return node === null ? others : [...others, { owner, node }];
    });
  }, []);
  return (
    <OverScreenContext value={draw}>
      <View style={styles.screen}>
        {children}
        {over.map(({ owner, node }) => (
          <View key={owner} style={styles.over}>
            {node}
          </View>
        ))}
      </View>
    </OverScreenContext>
  );
}

/** Draws its content on the layer of the `OverScreenProvider` around it, or in its place with none. */
export function OverScreen({ children }: { children: ReactNode }) {
  const draw = useContext(OverScreenContext);
  const owner = useId();
  useLayoutEffect(() => {
    draw?.(owner, children);
  }, [draw, owner, children]);
  useEffect(
    () => () => {
      draw?.(owner, null);
    },
    [draw, owner],
  );
  return draw === undefined ? <View style={styles.over}>{children}</View> : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  over: { ...StyleSheet.absoluteFill, pointerEvents: 'box-none' },
});
