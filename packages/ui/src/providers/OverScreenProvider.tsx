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

import { useTokensHere } from './TokensProvider';

interface Over {
  readonly owner: string;
  readonly node: ReactNode;
  readonly covers: boolean;
}

const OverScreenContext = createContext<
  ((owner: string, over: Omit<Over, 'owner'> | undefined) => void) | undefined
>(undefined);

const CoveredContext = createContext(false);

/** Whether something on the layer covers the window's foot now, so VoiceOver skips the tab bar under it. */
export const useUnderOverScreen = (): boolean => useContext(CoveredContext);

/**
 * The layer over every screen and the tab bar, for what a screen draws to the
 * window's edge without a modal, as the answer panel: the screen under it
 * still scrolls, and VoiceOver still reads it.
 */
export function OverScreenProvider({ children }: { children: ReactNode }) {
  const [over, setOver] = useState<readonly Over[]>([]);
  const draw = useCallback((owner: string, drawn: Omit<Over, 'owner'> | undefined) => {
    setOver((all) => {
      if (drawn === undefined) return all.filter((one) => one.owner !== owner);
      const over = { owner, ...drawn };
      // One drawn again keeps its place, so a panel that sinks never comes over a newer one.
      return all.some((one) => one.owner === owner)
        ? all.map((one) => (one.owner === owner ? over : one))
        : [...all, over];
    });
  }, []);
  return (
    <OverScreenContext value={draw}>
      <View style={styles.screen}>
        <CoveredContext value={over.some(({ covers }) => covers)}>{children}</CoveredContext>
        {over.map(({ owner, node }) => (
          <View key={owner} style={styles.over}>
            {node}
          </View>
        ))}
      </View>
    </OverScreenContext>
  );
}

/**
 * Draws its content on the layer of the `OverScreenProvider` around it, or in
 * its place with none, in the tokens of its place either way.
 */
export function OverScreen({
  covers = false,
  children,
}: {
  /** Whether it covers the window's foot now (`useUnderOverScreen`). */
  covers?: boolean;
  children: ReactNode;
}) {
  const draw = useContext(OverScreenContext);
  const owner = useId();
  const inTokensHere = useTokensHere();
  useLayoutEffect(() => {
    draw?.(owner, { node: inTokensHere(children), covers });
  }, [draw, owner, inTokensHere, children, covers]);
  useEffect(
    () => () => {
      draw?.(owner, undefined);
    },
    [draw, owner],
  );
  return draw === undefined ? <View style={styles.over}>{children}</View> : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  over: { ...StyleSheet.absoluteFill, pointerEvents: 'box-none' },
});
