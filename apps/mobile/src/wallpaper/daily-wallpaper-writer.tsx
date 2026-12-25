import { buildShareCardContent, type DailyWallpaperDay } from '@slovo/core';
import { useTokens, WallpaperCard } from '@slovo/ui';
import { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions, StyleSheet, View, type HostInstance } from 'react-native';

import { useComposition } from '../composition';
import { deviceClock } from '../device/device-clock';
import { nativeModules } from '../device/device-native-modules';
import { appGroup, edition, editionStrings } from '../edition/edition';
import { writeDailyWallpaper, type DailyWallpaperContainer } from './daily-wallpaper-file';

/** How long after the app comes to the foreground the write waits, so the Dashboard has chosen today's Word of the Day. */
const WRITE_DELAY_MS = 3000;

/** A path as a `file://` URL. */
const fileUrl = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

/**
 * The App Group's container through `expo-file-system`, and the capture of a
 * view; undefined where the binary lacks them (Android, an older build).
 */
const device = nativeModules.load('widget', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { Directory, File, Paths } =
    require('expo-file-system') as typeof import('expo-file-system');
  const viewShot = require('react-native-view-shot') as typeof import('react-native-view-shot');
  /* eslint-enable @typescript-eslint/no-require-imports */

  function shared() {
    const container = Paths.appleSharedContainers[appGroup];
    if (container === undefined) throw new Error(`The app has no App Group ${appGroup}`);
    return container;
  }
  const file = (name: string) => new File(shared(), name);

  const container: DailyWallpaperContainer = {
    async keep(drawn, name) {
      await new File(fileUrl(drawn)).move(file(name), { overwrite: true });
    },
    async write(name, text) {
      await file(name).write(text);
    },
    async replace(from, to) {
      await file(from).move(file(to), { overwrite: true });
    },
    names: () => Promise.resolve(new Directory(shared()).list().map(({ name }) => name)),
    remove(name) {
      const gone = file(name);
      if (gone.exists) gone.delete();
      return Promise.resolve();
    },
  };
  return { container, viewShot };
});

/** The day being drawn, and what to call once its view is laid out. */
interface Drawing {
  readonly day: DailyWallpaperDay;
  readonly laidOut: () => void;
}

/**
 * Writes the daily wallpaper into the App Group for the App Intent
 * «Шпалери зі словом дня»: a few seconds after the composition opens and
 * after each return to the foreground, and again on a change of Theme. It
 * draws each day the Core knows (`composition.dailyWallpaper`) as the share
 * sheet's wallpaper, at this phone's screen in the current Theme, off screen,
 * one day at a time, and captures it. Draws nothing on screen.
 */
export function DailyWallpaperWriter() {
  const composition = useComposition();
  const { colorScheme } = useTokens();
  const [drawing, setDrawing] = useState<Drawing | undefined>(undefined);
  const view = useRef<HostInstance>(null);

  useEffect(() => {
    if (device === undefined) return undefined;
    const { container, viewShot } = device;
    const screen = Dimensions.get('screen');
    let writing = Promise.resolve();
    let timer: ReturnType<typeof setTimeout> | undefined;

    function draw(day: DailyWallpaperDay): Promise<string> {
      return new Promise((resolve, reject) => {
        setDrawing({
          day,
          laidOut: () => {
            const shown = view.current;
            if (shown === null) {
              reject(new Error('The wallpaper view is gone'));
              return;
            }
            viewShot
              .captureRef(shown, {
                format: 'jpg',
                quality: 0.92,
                result: 'tmpfile',
                width: screen.width,
                height: screen.height,
              })
              .then(resolve, reject);
          },
        });
      });
    }

    function writeSoon() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        writing = writing
          .then(async () => {
            await writeDailyWallpaper(await composition.dailyWallpaper.days(), draw, container);
          })
          .finally(() => {
            setDrawing(undefined);
          });
      }, WRITE_DELAY_MS);
    }

    writeSoon();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') writeSoon();
      else clearTimeout(timer);
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [composition, colorScheme]);

  if (drawing === undefined) return null;
  const { body, label } = buildShareCardContent(
    { card: drawing.day.card },
    editionStrings,
    edition.locale,
    deviceClock,
  );
  if (body.kind !== 'word') return null;
  const screen = Dimensions.get('screen');
  return (
    <View
      key={drawing.day.date}
      ref={view}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.offScreen, { left: -2 * screen.width }]}
      onLayout={() => {
        // The frame after the layout, so the picture is drawn before the capture.
        requestAnimationFrame(drawing.laidOut);
      }}
    >
      <WallpaperCard
        lemma={body.lemma}
        grammar={body.grammar}
        definition={body.definition}
        label={label}
        width={screen.width}
        height={screen.height}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  offScreen: { position: 'absolute', top: 0 },
});
