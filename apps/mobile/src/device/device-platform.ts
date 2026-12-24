import { Platform } from 'react-native';

/** The platforms the app ships on. */
export type DevicePlatform = 'ios' | 'android';

/** The platform this build runs on. */
export const devicePlatform: DevicePlatform = Platform.OS === 'android' ? 'android' : 'ios';
