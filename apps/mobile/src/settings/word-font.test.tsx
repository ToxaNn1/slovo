import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { typeStyle, useTokens } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { editionDecor, editionTokenFile } from '../edition/edition';
import { AppProviders } from '../app-providers';
import { renderInGestureRoot } from '../shell/test-render';
import { settingsAt, testShell } from '../shell/test-support';
import { useSettings } from './settings';

/** The families on the phone, and the loads the test ends itself. */
const mockFonts = {
  loaded: new Set<string>(),
  loads: [] as { families: string[]; end: (error?: Error) => void }[],
};

jest.mock('expo-font', () => ({
  isLoaded: (family: string) => mockFonts.loaded.has(family),
  loadAsync: (map: Record<string, number>) =>
    new Promise<void>((resolve, reject) => {
      const families = Object.keys(map);
      mockFonts.loads.push({
        families,
        end: (error) => {
          if (error !== undefined) {
            reject(error);
            return;
          }
          for (const family of families) mockFonts.loaded.add(family);
          resolve();
        },
      });
    }),
}));

const mockLogged = jest.fn();
jest.mock('../diagnostics/log', () => ({
  ...jest.requireActual<object>('../diagnostics/log'),
  logError: (...args: unknown[]) => {
    mockLogged(...args);
  },
}));

const BRAND = editionTokenFile.fontFamilies;

/** A screen that draws a title and a text, and chooses any Word Font of the Edition. */
function Screen() {
  const tokens = useTokens();
  const { update } = useSettings();
  return (
    <>
      <Text style={typeStyle('heroWord', tokens)}>title</Text>
      <Text style={typeStyle('definition', tokens)}>text</Text>
      {(editionTokenFile.wordFonts ?? []).map(({ id }) => (
        <Pressable
          key={id}
          testID={id}
          onPress={() => {
            update({ wordFont: id });
          }}
        />
      ))}
    </>
  );
}

async function launch(wordFont: string) {
  await renderInGestureRoot(
    <AppProviders
      shell={testShell({ settings: await settingsAt({ wordFont }) })}
      decor={editionDecor}
    >
      <Screen />
    </AppProviders>,
  );
}

/** Ends the newest load, with `error` when it fails. */
async function endLoad(error?: Error) {
  await act(async () => {
    mockFonts.loads.at(-1)?.end(error);
    await Promise.resolve();
  });
}

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function expectDrawnIn(word: string | undefined, ui: string | undefined) {
  expect(screen.getByText('title')).toHaveStyle({ fontFamily: word });
  expect(screen.getByText('text')).toHaveStyle({ fontFamily: ui });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFonts.loaded.clear();
  mockFonts.loads = [];
  mockLogged.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('the Word Font at launch', () => {
  it('draws the default at once, and loads nothing', async () => {
    await launch('poster');

    expectDrawnIn(BRAND?.word, BRAND?.ui);
    expect(mockFonts.loads).toEqual([]);
  });

  it('draws the default for an id the Edition no longer has', async () => {
    await launch('plain');

    expectDrawnIn(BRAND?.word, BRAND?.ui);
    expect(mockFonts.loads).toEqual([]);
  });

  it('draws nothing until every file of the chosen font has loaded, all in one load', async () => {
    await launch('book');

    expect(screen.queryByText('title')).toBeNull();
    expect(mockFonts.loads.map(({ families }) => families)).toEqual([
      ['LiterataWord-ExtraBold', 'LiterataText-Regular', 'LiterataText-SemiBold'],
    ]);

    await endLoad();
    expectDrawnIn('LiterataWord-ExtraBold', 'LiterataText-Regular');
  });

  it('draws the default whole when one of the files fails, and logs it', async () => {
    await launch('book');
    mockFonts.loaded.add('LiterataWord-ExtraBold');
    await endLoad(new Error('no file'));

    expectDrawnIn(BRAND?.word, BRAND?.ui);
    expect(mockLogged).toHaveBeenCalledTimes(1);
  });

  it('waits a second at most: then the default, and the chosen font once it has loaded', async () => {
    await launch('book');
    await pass(999);
    expect(screen.queryByText('title')).toBeNull();

    await pass(1);
    expectDrawnIn(BRAND?.word, BRAND?.ui);

    await endLoad();
    expectDrawnIn('LiterataWord-ExtraBold', 'LiterataText-Regular');
  });
});

describe('a Word Font chosen later', () => {
  it('keeps the font drawn last until the new one has loaded', async () => {
    await launch('book');
    await endLoad();
    await fireEvent.press(screen.getByTestId('notebook'));
    await pass(5_000);
    expectDrawnIn('LiterataWord-ExtraBold', 'LiterataText-Regular');

    await endLoad();
    expectDrawnIn('PlaypenSansWord-ExtraBold', 'PlaypenSansText-Regular');
  });

  it('draws a font already loaded at once, and the default too', async () => {
    await launch('book');
    await endLoad();
    await fireEvent.press(screen.getByTestId('poster'));
    expectDrawnIn(BRAND?.word, BRAND?.ui);

    await fireEvent.press(screen.getByTestId('book'));
    expectDrawnIn('LiterataWord-ExtraBold', 'LiterataText-Regular');
    expect(mockFonts.loads).toHaveLength(1);
  });

  it('draws the last choice when an earlier one loads after it', async () => {
    await launch('poster');
    await fireEvent.press(screen.getByTestId('book'));
    await fireEvent.press(screen.getByTestId('notebook'));
    await endLoad();
    await act(async () => {
      mockFonts.loads[0]?.end();
      await Promise.resolve();
    });

    expectDrawnIn('PlaypenSansWord-ExtraBold', 'PlaypenSansText-Regular');
  });

  it('draws the default when it fails to load', async () => {
    await launch('book');
    await endLoad();
    await fireEvent.press(screen.getByTestId('notebook'));
    await endLoad(new Error('no file'));

    expectDrawnIn(BRAND?.word, BRAND?.ui);
    expect(mockLogged).toHaveBeenCalledTimes(1);
  });
});
