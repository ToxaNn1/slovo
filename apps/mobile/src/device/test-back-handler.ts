import { jest } from '@jest/globals';
import { BackHandler } from 'react-native';

/**
 * Android's Back under the real `deviceBack` and the navigators alike: they
 * all subscribe to React Native's `BackHandler`, which on iOS, where Jest
 * runs, keeps no one. `press` hands a press to them as Android does, the last
 * subscribed first, and says whether one of them took it. Call it before the
 * app renders; `jest.restoreAllMocks()` ends it.
 */
export function watchBackHandler(): { press(): boolean } {
  const takers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, take) => {
    takers.push(take);
    return {
      remove: () => {
        const at = takers.indexOf(take);
        if (at !== -1) takers.splice(at, 1);
      },
    };
  });
  return {
    press: () =>
      [...takers]
        .reverse()
        .some((take) => take({ type: 'hardwareBackPress', timeStamp: 0 }) === true),
  };
}
