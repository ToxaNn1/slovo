import { requireNativeModule } from 'expo';
import { Dimensions, PixelRatio, Platform, Share } from 'react-native';

import { nativeModules } from '../device/device-native-modules';
import { logError } from '../diagnostics/log';
import type { ShareCard, ShareFile } from '../shell-value';
import { shareCardImage } from './share-card';
import { shareTextFile } from './share-file';
import { createShareSheet, type AndroidShareChooser, type OpenShareSheet } from './share-sheet';

type FileSystemModule = typeof import('expo-file-system');

/**
 * The app's own chooser module on Android, or undefined on iOS and in a dev
 * client built before it. Required here and nowhere else.
 */
const androidChooser =
  Platform.OS === 'android'
    ? nativeModules.load('shareChooser', () =>
        requireNativeModule<AndroidShareChooser>('SlovoShareChooser'),
      )
    : undefined;

/**
 * The share window of this platform for files the cache of `fileSystem`
 * holds: the iOS share sheet, or the Android chooser with the file's content
 * URI. Undefined on an Android binary without the chooser, so nothing that
 * shares a file shows.
 */
function shareSheetOf(fileSystem: FileSystemModule): OpenShareSheet | undefined {
  if (Platform.OS !== 'android') return createShareSheet({ platform: 'ios', share: Share });
  if (androidChooser === undefined) return undefined;
  return createShareSheet({
    platform: 'android',
    chooser: androidChooser,
    contentUriOf: (url) => new fileSystem.File(url).contentUri,
  });
}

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

const cardShareSheet = modules === undefined ? undefined : shareSheetOf(modules.fileSystem);

/** A path as a `file://` URL. */
const fileUrl = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

/**
 * Shares a Share Card, drawn in `view` in a format, as a file named by what it
 * shows (`fileName`, without its extension), through the iOS share sheet or the
 * Android chooser, calling `onShared` once the reader sent it somewhere (on
 * Android, once the chooser closed), or undefined when the binary can't
 * capture a view or share a file, so no share button shows.
 */
export const shareCardOnDevice: ShareCard | undefined =
  modules === undefined || cardShareSheet === undefined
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
            openShareSheet: (url) => cardShareSheet(url),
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

const fileShareSheet = fileModules === undefined ? undefined : shareSheetOf(fileModules.fileSystem);

/**
 * The cache folder of the Data export's file: on Android a folder of its own,
 * which the next launch empties, as its file outlives the chooser (review
 * 26.12); on iOS the cache itself, the file deleted once the sheet closes.
 */
const sharedFilesFolder = (fileSystem: FileSystemModule) =>
  Platform.OS === 'android'
    ? new fileSystem.Directory(fileSystem.Paths.cache, 'shared-files')
    : fileSystem.Paths.cache;

/**
 * Deletes the files the last run handed to Android's chooser, once at launch,
 * before any new one: a Data export holds the reader's data in plain text.
 * Does nothing on iOS, which keeps none. A failure is logged.
 */
export function sweepSharedFiles(): void {
  if (Platform.OS !== 'android' || fileModules === undefined) return;
  try {
    const folder = sharedFilesFolder(fileModules.fileSystem);
    if (folder.exists) folder.delete();
  } catch (error) {
    logError('Could not delete the shared files of the last run', error);
  }
}

/**
 * Writes a file to the cache, hands it to the iOS share sheet or the Android
 * chooser and deletes it once the sheet closes, on Android at the next launch:
 * the Data export's only way off the device (ADR 0135).
 */
export const shareFileOnDevice: ShareFile | undefined =
  fileModules === undefined || fileShareSheet === undefined
    ? undefined
    : (shared) => {
        const { fileSystem } = fileModules;
        const cached = (name: string) => new fileSystem.File(sharedFilesFolder(fileSystem), name);
        return shareTextFile(
          {
            async writeToCache(name, text) {
              const file = cached(name);
              file.create({ intermediates: true, overwrite: true });
              await file.write(text);
              return file.uri;
            },
            openShareSheet: (url, title) => fileShareSheet(url, title),
            deleteFromCache(name) {
              const file = cached(name);
              if (file.exists) file.delete();
            },
            deleteShared: Platform.OS === 'android' ? 'atNextLaunch' : 'whenClosed',
          },
          shared,
        );
      };
