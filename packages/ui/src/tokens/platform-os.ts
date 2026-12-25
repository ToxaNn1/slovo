/**
 * The platform the app is drawn on, chosen by file: Metro takes
 * `platform-os.android.ts` on Android and this file everywhere else (iOS,
 * Node and the tests). No `react-native` here: the app config loads the tokens
 * in Node.
 */
export const drawnOn: 'ios' | 'android' = 'ios';
