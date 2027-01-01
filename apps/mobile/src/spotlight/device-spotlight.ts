import { requireNativeModule } from 'expo';

import { nativeModules } from '../device/device-native-modules';
import { activeEditionId } from '../edition/edition';
import { createSpotlightIndex, type SpotlightModule } from './spotlight-index';

const native = nativeModules.load('spotlight', () =>
  requireNativeModule<SpotlightModule>('SlovoSpotlight'),
);

/**
 * The iPhone search's index of the app, through the app's own Spotlight
 * module (`modules/spotlight`); none where the installed binary lacks the
 * module, as on Android. Its items open in the active Edition.
 */
export const deviceSpotlight =
  native === undefined ? undefined : createSpotlightIndex(native, activeEditionId);
