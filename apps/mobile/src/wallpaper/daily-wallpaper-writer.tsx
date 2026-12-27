import { buildShareCardContent, type DailyWallpaperDay } from '@slovo/core';
import { useTokens, WallpaperCard } from '@slovo/ui';
import { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions, StyleSheet, View, type HostInstance } from 'react-native';

import { useComposition } from '../composition';
import { deviceClock } from '../device/device-clock';
import { nativeModules } from '../device/device-native-modules';
import { appGroup, edition, editionStrings } from '../edition/edition';
import { writeDailyWallpaper, type DailyWallpaperContainer } from './daily-wallpaper-file';

/**
 * How long the write waits after the app comes to the foreground, so the
 * Dashboard has chosen today's Word of the Day, and after the coming days'
 * Words change, so changes one after another are written once.
 */
const WRITE_DELAY_MS = 3000;

/** The version of the wallpaper's look: a new one draws every day's picture again. */
const DRAWING = 2;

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
    async read(name) {
      const there = file(name);
      return there.exists ? there.text() : undefined;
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

/** The texts of a Word's wallpaper. */
function wordOf(card: DailyWallpaperDay['card']) {
  const { body, label } = buildShareCardContent(
    { card },
    editionStrings,
    edition.locale,
    deviceClock,
  );
  return body.kind === 'word' ? { ...body, label } : undefined;
}

/** The day being drawn, and what to call once its card is drawn at its final size. */
interface Drawing {
  readonly day: DailyWallpaperDay;
  readonly settled: () => void;
}

/**
 * Writes the daily wallpaper into the App Group for the App Intent
 * «Шпалери зі словом дня»: a few seconds after the composition opens and
 * after each return to the foreground, and again once a coming day's Word
 * changes, such as one Seen in the Feed, or the Theme or the Word Font does. It
 * draws, of the days the Core knows (`composition.dailyWallpaper`), each whose
 * picture would change as the share sheet's wallpaper, at this phone's screen in the current Theme, off screen,
 * one day at a time, and captures it. Draws nothing on screen.
 */
export function DailyWallpaperWriter() {
  const composition = useComposition();
  const { colors, headword } = useTokens();
  // What the picture takes from the app rather than from its Word.
  const look = [
    DRAWING,
    colors.background,
    colors.ink,
    colors.muted,
    colors.accent,
    headword.family,
  ].join();
  const [drawing, setDrawing] = useState<Drawing | undefined>(undefined);
  const view = useRef<HostInstance>(null);

  useEffect(() => {
    if (device === undefined) return undefined;
    const { container, viewShot } = device;
    const screen = Dimensions.get('screen');
    let writing = Promise.resolve();
    let timer: ReturnType<typeof setTimeout> | undefined;

    function shows({ card }: DailyWallpaperDay): string {
      const { lemma, grammar, definition } = wordOf(card) ?? {};
      return JSON.stringify([lemma, grammar, definition, look, screen.width, screen.height]);
    }

    function draw(day: DailyWallpaperDay): Promise<string> {
      return new Promise((resolve, reject) => {
        setDrawing({
          day,
          settled: () => {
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
            const days = await composition.dailyWallpaper.days();
            await writeDailyWallpaper(days, { shows, draw }, container);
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
    const stopFollowing = composition.dailyWallpaper.subscribe(() => {
      if (AppState.currentState === 'active') writeSoon();
    });
    return () => {
      clearTimeout(timer);
      stopFollowing();
      subscription.remove();
    };
  }, [composition, look]);

  if (drawing === undefined) return null;
  const word = wordOf(drawing.day.card);
  if (word === undefined) return null;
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
    >
      <WallpaperCard
        overline={editionStrings.share.wordOfTheDay}
        lemma={word.lemma}
        grammar={word.grammar}
        definition={word.definition}
        label={word.label}
        width={screen.width}
        height={screen.height}
        onSettled={() => {
          // A frame later, so the picture is drawn before the capture.
          requestAnimationFrame(drawing.settled);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  offScreen: { position: 'absolute', top: 0 },
});
