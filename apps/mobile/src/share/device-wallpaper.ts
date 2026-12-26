import { requireNativeModule } from 'expo';
import { Dimensions, Linking } from 'react-native';
import type { HostInstance } from 'react-native';
import type { ShareSheetWallpaper } from '@slovo/ui';

import { nativeModules } from '../device/device-native-modules';
import { useEditionInEffect } from '../edition/remote-switches';
import { saveWallpaper } from './wallpaper';

/** The app's own Photos module (`modules/photos`). */
interface PhotosNativeModule {
  addImage(file: string): Promise<'saved' | 'denied'>;
}

/**
 * `react-native-view-shot` and the Photos module, or undefined where the
 * installed binary lacks either (Android, an older build): no wallpaper then.
 */
const modules = nativeModules.load('photos', () => ({
  photos: requireNativeModule<PhotosNativeModule>('SlovoPhotos'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  viewShot: require('react-native-view-shot') as typeof import('react-native-view-shot'),
}));

/**
 * The wallpaper format of the share sheet on this phone, calling `onSaved`
 * once a wallpaper is in Photos; undefined while the `wallpapers` switch is
 * off or the binary cannot save to Photos.
 */
export function useDeviceWallpaper(onSaved: () => void): ShareSheetWallpaper | undefined {
  const on = useEditionInEffect().isFeatureEnabled('wallpapers');
  if (!on || modules === undefined) return undefined;
  const { photos, viewShot } = modules;
  // The whole screen in points; captured at its scale, the picture has its pixels.
  const screen = Dimensions.get('screen');
  return {
    screen: { width: screen.width, height: screen.height },
    onSave: (view: HostInstance) =>
      saveWallpaper(
        {
          capture: () =>
            viewShot.captureRef(view, {
              format: 'png',
              result: 'tmpfile',
              width: screen.width,
              height: screen.height,
            }),
          addImage: (url) => photos.addImage(url),
        },
        onSaved,
      ),
    onOpenSettings: () => {
      void Linking.openSettings();
    },
  };
}
