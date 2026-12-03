import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * The system's Reduce Motion, `undefined` until it answers; asked only while
 * `asking` is true. The first answer counts until the system announces a
 * change, which is newer.
 */
export function useSystemReduceMotion(asking: boolean): boolean | undefined {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    if (!asking) return undefined;
    let answered = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (!answered) setEnabled(on);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
      answered = true;
      setEnabled(on);
    });
    return () => {
      answered = true;
      subscription.remove();
    };
  }, [asking]);
  return enabled;
}
