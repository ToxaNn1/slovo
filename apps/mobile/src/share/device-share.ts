import { Dimensions, PixelRatio, Share } from 'react-native';

import { nativeModules } from '../device/device-native-modules';
import type { ShareCard, ShareFile } from '../shell-value';
import { shareCardImage } from './share-card';
import { shareTextFile } from './share-file';

/**
 * `react-native-view-shot` and `expo-file-system`, or undefined when the
 * installed binary can't capture a view (a dev client built before the 0.6
 * batch). They are required here and nowhere else: a static import would stop
 * the app at start.
 */
const modules = nativeModules.load('shareCapture', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  viewShot: require('react-native-view-shot') as typeof import('react-native-view-shot'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  fileSystem: require('expo-file-system') as typeof import('expo-file-system'),
}));

/** A path as a `file://` URL. */
const fileUrl = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

/**
 * Shares a Share Card, drawn in `view` in a format, as a file named by what it
 * shows (`fileName`, without its extension), through the iOS share sheet, calling
 * `onShared` once the reader sent it somewhere, or undefined when the binary can't capture a view, so no share button shows.
 */
export const shareCardOnDevice: ShareCard | undefined =
  modules === undefined
    ? undefined
    : (view, fileName, format, onShared) => {
        const { viewShot, fileSystem } = modules;
        const screen = Dimensions.get('screen');
        return shareCardImage(
          {
            screen: {
              width: screen.width * PixelRatio.get(),
              height: screen.height * PixelRatio.get(),
            },
            // The capture takes its size in points and draws at the screen's scale; the
            // share sheet lays the card out at exactly this size, so nothing is stretched.
            capture: ({ width, height }) =>
              viewShot.captureRef(view, {
                format: 'png',
                result: 'tmpfile',
                width: width / PixelRatio.get(),
                height: height / PixelRatio.get(),
              }),
            async keepInCache(file, name) {
              const kept = new fileSystem.File(fileSystem.Paths.cache, name);
              await new fileSystem.File(fileUrl(file)).move(kept, { overwrite: true });
              return kept.uri;
            },
            async openShareSheet(url) {
              const { action } = await Share.share({ url });
              return action === Share.sharedAction ? 'shared' : 'cancelled';
            },
          },
          fileName,
          format,
          onShared,
        );
      };

/** `expo-file-system`, or undefined when the installed binary has none, so no Data export row shows. */
const fileModules = nativeModules.load('dataExport', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  fileSystem: require('expo-file-system') as typeof import('expo-file-system'),
}));

/**
 * Writes a file to the cache, hands it to the iOS share sheet and deletes it
 * once the sheet closes: the Data export's only way off the device (ADR 0135).
 */
export const shareFileOnDevice: ShareFile | undefined =
  fileModules === undefined
    ? undefined
    : (file) => {
        const { fileSystem } = fileModules;
        return shareTextFile(
          {
            async writeToCache(name, text) {
              const cached = new fileSystem.File(fileSystem.Paths.cache, name);
              cached.create({ overwrite: true });
              await cached.write(text);
              return cached.uri;
            },
            async openShareSheet(url, title) {
              const { action } = await Share.share({ url, title });
              return action === Share.sharedAction ? 'shared' : 'cancelled';
            },
            deleteFromCache(name) {
              const cached = new fileSystem.File(fileSystem.Paths.cache, name);
              if (cached.exists) cached.delete();
            },
          },
          file,
        );
      };
