import { describe, expect, it, jest } from '@jest/globals';
import { BottomSheet } from '@slovo/ui';
import { screen } from '@testing-library/react-native';
import { act } from 'react';

import { editionStrings } from './edition/edition';
import { setSplashPlaying } from './shell/splash-over';
import { CLEAR_SCREEN_MS } from './mascot/mascot';
import { renderApp } from './shell/test-app';
import { createFullDisk } from './user-state/full-disk';
import { FullDiskToast } from './full-disk-toast';
import { storedUserStateOpening, type OpenDatabase } from './user-state/stored-user-state';
import type { UserStateDatabase } from './user-state/user-state-sqlite';

/** How a write reads when it fails on a full disk: as `execAsync` says it, and as a statement does. */
const fullDiskErrors = [
  'database or disk is full',
  "Calling the 'runAsync' function has failed\n→ Caused by: Error code 13: database or disk is full",
];

/** A phone whose user state opens empty, with writes that fail as the test says. */
function phone() {
  let failure: Error | undefined;
  const db: UserStateDatabase = {
    execAsync: () => Promise.resolve(),
    getFirstAsync: () => Promise.resolve(null),
    getAllAsync: () => Promise.resolve([]),
    withExclusiveTransactionAsync: (task) =>
      failure === undefined ? task({ runAsync: () => Promise.resolve() }) : Promise.reject(failure),
  };
  const fullDisk = createFullDisk();
  const opening = storedUserStateOpening('uk', () => Promise.resolve(db), fullDisk);
  return {
    fullDisk,
    /** A write of the reader's Vibration, which rejects with `message`. */
    failToWrite: async (message: string) => {
      const { userState } = await opening.opened();
      failure = new Error(message);
      await expect(userState.write(new Map([['settings.vibration', 'false']]))).rejects.toThrow(
        message,
      );
    },
  };
}

const message = editionStrings.diskFull;
const toasts = () =>
  screen.queryAllByText(message, { normalizer: (text) => text.replace(/\u00a0/g, ' ') });

/** Waits out the moment the screen must be clear of sheets before the toast. */
const clearScreen = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, CLEAR_SCREEN_MS + 50)));

describe('the toast of a full disk', () => {
  it.each(fullDiskErrors)('shows once a write of the user state fails with «%s»', async (error) => {
    const { fullDisk, failToWrite } = phone();
    await renderApp(<FullDiskToast fullDisk={fullDisk} />);
    expect(toasts()).toHaveLength(0);

    await act(() => failToWrite(error));

    await clearScreen();

    expect(toasts()).toHaveLength(1);
  });

  it('shows once per app run, however many writes fail and wherever it is drawn again', async () => {
    const { fullDisk, failToWrite } = phone();
    const first = await renderApp(<FullDiskToast fullDisk={fullDisk} />);
    await act(() => failToWrite('database or disk is full'));
    await clearScreen();
    expect(toasts()).toHaveLength(1);
    await first.unmount();

    await renderApp(<FullDiskToast fullDisk={fullDisk} />);
    await act(() => failToWrite('database or disk is full'));

    await clearScreen();

    expect(toasts()).toHaveLength(0);
  });

  it.each(['Error code 5: database is locked', 'disk I/O error'])(
    'says nothing when a write fails with «%s»',
    async (error) => {
      const { fullDisk, failToWrite } = phone();
      await renderApp(<FullDiskToast fullDisk={fullDisk} />);

      await act(() => failToWrite(error));

      await clearScreen();

      expect(toasts()).toHaveLength(0);
    },
  );

  it('shows when the user state fails to open on a full disk, once the launch splash is gone', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fullDisk = createFullDisk();
    const failing: OpenDatabase = () => Promise.reject(new Error('database or disk is full'));
    setSplashPlaying(true);
    expect((await storedUserStateOpening('uk', failing, fullDisk).opened()).kind).toBe('in-memory');

    await renderApp(<FullDiskToast fullDisk={fullDisk} />);
    await clearScreen();
    expect(toasts()).toHaveLength(0);

    await act(async () => {
      setSplashPlaying(false);
      await Promise.resolve();
    });
    await clearScreen();
    expect(toasts()).toHaveLength(1);
  });

  it('waits for an open sheet, which would cover it, to close', async () => {
    const { fullDisk, failToWrite } = phone();
    const under = (open: boolean) => (
      <>
        <BottomSheet visible={open} onClose={() => undefined}>
          {null}
        </BottomSheet>
        <FullDiskToast fullDisk={fullDisk} />
      </>
    );
    const { unmount } = await renderApp(under(true));
    await act(() => failToWrite('database or disk is full'));
    await clearScreen();
    expect(toasts()).toHaveLength(0);
    await unmount();

    await renderApp(under(false));
    await clearScreen();
    expect(toasts()).toHaveLength(1);
  });

  it('says nothing when the user state fails to open for another reason', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fullDisk = createFullDisk();
    const failing: OpenDatabase = () => Promise.reject(new Error('disk I/O error'));
    await storedUserStateOpening('uk', failing, fullDisk).opened();

    await renderApp(<FullDiskToast fullDisk={fullDisk} />);

    await clearScreen();

    expect(toasts()).toHaveLength(0);
  });
});
