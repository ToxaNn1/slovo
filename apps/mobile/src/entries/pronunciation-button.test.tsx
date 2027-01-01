import { describe, expect, it, jest } from '@jest/globals';
import type { RecordingRow } from '@slovo/contracts';
import { type Edition, type FeatureSwitch, type UserSettings } from '@slovo/core';
import { loadEdition } from '@slovo/core/testing';
import * as Speech from 'expo-speech';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { activeEditionFiles, edition, editionStrings } from '../edition/edition';
import { useSettings } from '../settings/settings';
import { opened, packWithMedia, settingsAt, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';
import { playAsk } from './card-ask';
import { LemmaPronunciation, useSampleReading } from './pronunciation-button';

const { config } = activeEditionFiles;

const word = 'w_card';

/** The Recording of the card's Word in each Narrator Voice, as the audio module gets it. */
const cardRecordings: Record<string, number> = { solomiia: 201, taras: 202 };

/** The live Recording row of a Word in a Narrator Voice, whose file the app bundles. */
function bundledRow(wordId: string, narratorVoice: string): RecordingRow {
  return {
    wordId,
    narratorVoice,
    recordingKind: 'plain',
    hash: 'h'.repeat(64),
    size: 1_000,
    durationMs: 900,
    retired: false,
  };
}

/** The pack of the test: the card's Word in two voices and the sample Word in the default one. */
const pack = () =>
  packWithMedia({
    recordings: [
      bundledRow(word, 'solomiia'),
      bundledRow(word, 'taras'),
      bundledRow(edition.narratorVoiceSample.word, 'solomiia'),
    ],
  });

/** The Recordings the audio module plays, each with the call that ends its reading; a stop clears them. */
const played: { recording: number; end: () => void }[] = [];

jest.mock('../edition/edition', () => {
  const actual = jest.requireActual<typeof import('../edition/edition')>('../edition/edition');
  return {
    ...actual,
    activeEditionFiles: {
      ...actual.activeEditionFiles,
      // Bundled by Media Store path, each the file of a row of `packWithMedia` below, hash `h…`.
      starterMedia: {
        [`recordings/solomiia/plain/w_card.${'h'.repeat(64)}.mp3`]: 201,
        [`recordings/taras/plain/w_card.${'h'.repeat(64)}.mp3`]: 202,
        [`recordings/solomiia/plain/${actual.edition.narratorVoiceSample.word}.${'h'.repeat(64)}.mp3`]: 301,
      },
    },
  };
});
jest.mock('../sounds/interface-sounds', () => ({
  ...jest.requireActual<object>('../sounds/interface-sounds'),
  recordingPlayer: {
    play: (recording: number, end: () => void) => {
      played.push({ recording, end });
    },
    stop: () => {
      played.length = 0;
    },
  },
  feedMusicPlayer: {
    onStopped: () => undefined,
    hold: () => () => undefined,
    duck: (reading: boolean) => {
      mockDucked.push(reading);
    },
  },
}));
/** What the Feed Music was told: whether a Word is being read. */
const mockDucked: boolean[] = [];

/** The UA Edition as it ships, with the Feature Switches named set as given. */
function editionWith(switches: Partial<Record<FeatureSwitch, boolean>>): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  const states = Object.fromEntries(
    Object.entries(switches).map(([name, on]) => [name, on ? 'on' : 'off']),
  );
  return loadEdition({ ...rest, featureSwitches: { ...featureSwitches, ...states } });
}

/** Taps the Pronunciation button of a Word card under the settings and switches given; gives the Recording it played. */
async function tapCard(
  changes: Partial<UserSettings>,
  switches: Partial<Record<FeatureSwitch, boolean>> = {},
): Promise<number | undefined> {
  const shell = testShell({
    composition: opened(await testShell().composition.opened()),
    languagePack: pack(),
    remoteSwitches: switchedTo(editionWith(switches)),
    settings: await settingsAt(changes),
  });
  await renderApp(<LemmaPronunciation lemma="заграва" entryId={word} />, { shell });
  played.length = 0;
  await fireEvent.press(await screen.findByTestId('word-pronunciation'));
  const reading = played[0];
  // The reading ends, so the next test starts from a silent card.
  await act(() => {
    reading?.end();
  });
  return reading?.recording;
}

describe('A Word card › Narrator Voice', () => {
  it('reads its Word in the voice the reader chose', async () => {
    expect(await tapCard({ narratorVoice: 'taras' })).toBe(cardRecordings['taras']);
  });

  it("reads its Word in the Edition's default voice while the voice switch is off", async () => {
    expect(await tapCard({ narratorVoice: 'taras' }, { narratorVoice: false })).toBe(
      cardRecordings['solomiia'],
    );
  });

  it("reads its Word in the Edition's default voice for a voice the Edition does not have", async () => {
    expect(await tapCard({ narratorVoice: 'nobody' })).toBe(cardRecordings['solomiia']);
  });
});

describe('A Word card › Feed Music', () => {
  it('goes quieter while the Word is read and comes back once it ends', async () => {
    mockDucked.length = 0;
    await tapCard({});

    expect(mockDucked).toEqual([true, false]);
  });
});

/** Renders the Pronunciation button of a Word card under the settings and switches given. */
async function renderCard(
  entryId: string,
  changes: Partial<UserSettings>,
  switches: Partial<Record<FeatureSwitch, boolean>>,
) {
  const shell = testShell({
    composition: opened(await testShell().composition.opened()),
    languagePack: pack(),
    remoteSwitches: switchedTo(editionWith(switches)),
    settings: await settingsAt(changes),
  });
  await renderApp(<LemmaPronunciation lemma="заграва" entryId={entryId} />, { shell });
  played.length = 0;
}

describe('A Word card › opened to play from the widget', () => {
  /** Renders the card of `entryId` after the Entry screen asked to play `asked`; gives the Recordings played untapped. */
  async function openAsked(
    asked: string,
    entryId: string,
    { replaced = false, forgotten = false }: { replaced?: boolean; forgotten?: boolean } = {},
  ): Promise<readonly number[]> {
    const shell = testShell({
      composition: opened(await testShell().composition.opened()),
      languagePack: pack(),
      remoteSwitches: switchedTo(editionWith({})),
      settings: await settingsAt({}),
    });
    played.length = 0;
    // The Entry screen of the same Entry that a new one replaces lets go of its own ask after the new one asked.
    const dropBefore = replaced ? playAsk.ask(asked) : undefined;
    const drop = playAsk.ask(asked);
    dropBefore?.();
    if (forgotten) drop();
    await renderApp(<LemmaPronunciation lemma="заграва" entryId={entryId} />, { shell });
    await screen.findByTestId('word-pronunciation');
    const recordings = played.map(({ recording }) => recording);
    await act(() => {
      played[0]?.end();
    });
    return recordings;
  }

  it('reads its Word once as it shows, without a tap', async () => {
    expect(await openAsked(word, word)).toEqual([cardRecordings['solomiia']]);
  });

  it('reads nothing on the card of another Entry', async () => {
    expect(await openAsked('w_other', word)).toEqual([]);
  });

  it('still reads its Word when the screen it replaced, of the same Entry, lets go of its own ask', async () => {
    expect(await openAsked(word, word, { replaced: true })).toEqual([cardRecordings['solomiia']]);
  });

  it('reads nothing once the screen that asked lets go of its ask before the card shows', async () => {
    expect(await openAsked(word, word, { forgotten: true })).toEqual([]);
  });
});

const { pronunciation: texts } = editionStrings.wordCard;

describe('A Word card › Recordings only (ADR 0195)', () => {
  it('shows a Word with no Recording in the chosen voice disabled, and a tap says which voice lacks it', async () => {
    await renderCard(word, { narratorVoice: 'marta' }, { recordedOnly: true });

    const button = await screen.findByTestId('word-pronunciation');
    expect(await screen.findByRole('button', { disabled: true })).toBe(button);
    await fireEvent.press(button);

    expect(
      await screen.findByText(texts.otherVoices.replace('{voice}', 'Марта')),
    ).toBeOnTheScreen();
    expect(played).toEqual([]);
  });

  it('shows a Word with no Recording at all disabled, and a tap says so', async () => {
    await renderCard('w_silent', {}, { recordedOnly: true });

    const button = await screen.findByRole('button', { disabled: true });
    await fireEvent.press(button);

    expect(await screen.findByText(texts.noRecording)).toBeOnTheScreen();
    expect(played).toEqual([]);
  });

  it('keeps a Word with a Recording in the chosen voice enabled and plays it', async () => {
    await renderCard(word, { narratorVoice: 'taras' }, { recordedOnly: true });

    const button = await screen.findByTestId('word-pronunciation');
    await fireEvent.press(button);

    expect(screen.queryByRole('button', { disabled: true })).toBeNull();
    expect(played.map(({ recording }) => recording)).toEqual([cardRecordings['taras']]);
    await act(() => {
      played[0]?.end();
    });
  });

  it('keeps a Word without a Recording enabled while the switch is off', async () => {
    await renderCard('w_silent', {}, { recordedOnly: false });

    await screen.findByTestId('word-pronunciation');

    expect(screen.queryByRole('button', { disabled: true })).toBeNull();
  });
});

describe('A Word card › Analytics (ADR 0068)', () => {
  /** Taps the card of `entryId` once; gives the Words sent as a Pronunciation played. */
  async function tapAndCount(entryId: string): Promise<readonly string[]> {
    const composition = await testShell().composition.opened();
    const sent = jest.spyOn(composition.analytics, 'pronunciationPlayed');
    const shell = testShell({
      composition: opened(composition),
      languagePack: pack(),
      remoteSwitches: switchedTo(editionWith({})),
      settings: await settingsAt({}),
    });
    await renderApp(<LemmaPronunciation lemma="заграва" entryId={entryId} />, { shell });
    played.length = 0;
    await fireEvent.press(await screen.findByTestId('word-pronunciation'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const words = sent.mock.calls.map(([id]) => id);
    await act(() => {
      played[0]?.end();
    });
    return words;
  }

  it('counts a Pronunciation played once its Word starts playing', async () => {
    expect(await tapAndCount(word)).toEqual([word]);
  });

  it('counts nothing for a tap whose Word does not play: no Recording and no device voice', async () => {
    jest.spyOn(Speech, 'getAvailableVoicesAsync').mockResolvedValueOnce([]);
    expect(await tapAndCount('w_silent')).toEqual([]);
  });
});

/** The voice screen's sample, read from one button, beside a «Звуки» switch. */
function SampleWithSounds() {
  const sample = useSampleReading();
  const { update } = useSettings();
  return (
    <>
      <Pressable testID="sample" onPress={sample.toggle}>
        <Text>{sample.playing ? 'playing' : 'idle'}</Text>
      </Pressable>
      <Pressable
        testID="sounds-off"
        onPress={() => {
          update({ sounds: false });
        }}
      />
    </>
  );
}

describe('The voice screen › «Звуки»', () => {
  it('stops the sample Word when «Звуки» go off while it reads', async () => {
    const shell = testShell({
      composition: opened(await testShell().composition.opened()),
      languagePack: pack(),
      remoteSwitches: switchedTo(editionWith({})),
      settings: await settingsAt({}),
    });
    await renderApp(<SampleWithSounds />, { shell });
    played.length = 0;
    await fireEvent.press(await screen.findByTestId('sample'));
    expect(screen.getByText('playing')).toBeOnTheScreen();
    expect(played.map(({ recording }) => recording)).toEqual([301]);

    await fireEvent.press(screen.getByTestId('sounds-off'));

    expect(await screen.findByText('idle')).toBeOnTheScreen();
    expect(played).toEqual([]);
  });
});
