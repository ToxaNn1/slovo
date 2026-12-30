import { requireNativeModule } from 'expo';
import appIconList from 'slovo-app/icons';

import { nativeModules } from '../device/device-native-modules';
import { createAppIcons, type AppIconNativeModule } from './app-icons';

/**
 * The icon on this iPhone's home screen, through the app's own module
 * (`modules/app-icon`); none where the installed binary lacks it.
 */
export const deviceAppIcons = createAppIcons(
  nativeModules.load('appIcon', () => requireNativeModule<AppIconNativeModule>('SlovoAppIcon')),
  appIconList,
);

/** Every app icon with its small preview picture, in the AppConfig's order. */
export const appIconPreviews = appIconList.icons;
