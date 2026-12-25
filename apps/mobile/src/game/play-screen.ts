import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';

/**
 * Ties a screen pushed for one play, a List Game or Flashcards, to that play.
 * However the screen goes (its ✕, its end's button, a system back), its play
 * is left with it, once it is off the stack, so nothing goes blank on the
 * way. A screen with no play on, such as one a link opened or one whose
 * composition was opened again, goes back, or to `home` with nothing before
 * it. Keep `leave` the same from render to render: it runs after the screen
 * is gone, so it reads nothing of it.
 */
export function usePlayScreen({
  on,
  leave,
  home,
}: {
  on: boolean;
  leave: () => void;
  home: '/game' | '/saved';
}): void {
  const router = useRouter();
  const navigation = useNavigation();
  useEffect(() => {
    const stop = navigation.addListener('removed', leave);
    // The event comes after this cleanup, so the listener outlives it by a microtask.
    return () => {
      queueMicrotask(stop);
    };
  }, [navigation, leave]);
  const goBack = useEffectEvent(() => {
    if (router.canGoBack()) router.back();
    else router.replace(home);
  });
  useEffect(() => {
    if (!on) goBack();
  }, [on]);
}
