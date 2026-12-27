import { requireNativeModule } from 'expo';
import { Dimensions, Linking, PixelRatio } from 'react-native';
import type { ShareSheetFormat, ShareSheetPhotos } from '@slovo/ui';
import { shareImage } from '@slovo/ui/tokens';

import { deviceClock } from '../device/device-clock';
import { nativeModules } from '../device/device-native-modules';
import { useEditionInEffect } from '../edition/remote-switches';
import { lockScreenTexts } from './lock-screen';
import { saveToPhotos } from './photos';

/** The app's own Photos module (`modules/photos`). */
interface PhotosNativeModule {
  addImage(file: string): Promise<'saved' | 'denied'>;
}

/**
 * `react-native-view-shot` and the Photos module, or undefined where the
 * installed binary lacks either (Android, an older build): no saving then.
 */
const modules = nativeModules.load('photos', () => ({
  photos: requireNativeModule<PhotosNativeModule>('SlovoPhotos'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  viewShot: require('react-native-view-shot') as typeof import('react-native-view-shot'),
}));

/** The picture's size in points: captured at the screen's scale, it has the pixels of its format. */
function pictureSize(format: ShareSheetFormat) {
  if (format === 'wallpaper') return Dimensions.get('screen');
  const { width, height } = shareImage[format];
  return { width: width / PixelRatio.get(), height: height / PixelRatio.get() };
}

/**
 * Saving to Photos from the share sheet on this phone, calling `onSaved` with
 * the format once the picture is in Photos; undefined where the binary cannot
 * save. The wallpaper format comes with it while the `wallpapers` switch is on.
 */
export function useDevicePhotos(
  onSaved: (format: ShareSheetFormat) => void,
): ShareSheetPhotos | undefined {
  const edition = useEditionInEffect();
  if (modules === undefined) return undefined;
  const { photos, viewShot } = modules;
  const screen = Dimensions.get('screen');
  return {
    wallpaper: edition.isFeatureEnabled('wallpapers')
      ? {
          width: screen.width,
          height: screen.height,
          lockScreen: () => lockScreenTexts(deviceClock, edition.locale),
        }
      : undefined,
    onSave: (view, format) => {
      const { width, height } = pictureSize(format);
      return saveToPhotos(
        {
          capture: () =>
            viewShot.captureRef(view, { format: 'png', result: 'tmpfile', width, height }),
          addImage: (url) => photos.addImage(url),
        },
        () => {
          onSaved(format);
        },
      );
    },
    onOpenSettings: () => {
      void Linking.openSettings();
    },
  };
}
