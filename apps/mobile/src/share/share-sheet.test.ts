import { describe, expect, it } from 'vitest';

import { createShareSheet, type AndroidShareChooser, type IosShare } from './share-sheet';

const cardUrl = 'file:///data/cache/slovo-word.png';
const exportUrl = 'file:///data/cache/slovo-data.json';

/** React Native's Share on iOS: answers with the action the reader took. */
function fakeIosShare(action: 'sharedAction' | 'dismissedAction') {
  const shared: { url: string; title?: string }[] = [];
  const share: IosShare = {
    sharedAction: 'sharedAction',
    share(content) {
      shared.push(content);
      return Promise.resolve({ action });
    },
  };
  return { share, shared };
}

/** The Android chooser module: records what it opened, closes when told. */
function fakeAndroidChooser() {
  const opened: { contentUri: string; mimeType: string; title: string | null }[] = [];
  const closers: (() => void)[] = [];
  const chooser: AndroidShareChooser = {
    open(contentUri, mimeType, title) {
      opened.push({ contentUri, mimeType, title });
      return new Promise<void>((resolve) => {
        closers.push(resolve);
      });
    },
  };
  const close = () => {
    for (const resolve of closers) resolve();
  };
  return { chooser, opened, close };
}

const contentUriOf = (url: string) =>
  url.replace('file:///data/cache/', 'content://app.slovo.uk.FileSystemFileProvider/cached/');

describe('the device share on iOS', () => {
  it('hands the file URL to the share sheet and answers shared when the reader sent it', async () => {
    const { share, shared } = fakeIosShare('sharedAction');
    const openShareSheet = createShareSheet({ platform: 'ios', share });

    await expect(openShareSheet(exportUrl, 'Мої дані')).resolves.toBe('shared');
    expect(shared).toEqual([{ url: exportUrl, title: 'Мої дані' }]);
  });

  it('answers cancelled when the reader closed the sheet', async () => {
    const { share, shared } = fakeIosShare('dismissedAction');
    const openShareSheet = createShareSheet({ platform: 'ios', share });

    await expect(openShareSheet(cardUrl)).resolves.toBe('cancelled');
    expect(shared).toEqual([{ url: cardUrl }]);
  });
});

describe('the device share on Android', () => {
  it('opens the chooser with the image of a Share Card as a content URI', async () => {
    const { chooser, opened, close } = fakeAndroidChooser();
    const openShareSheet = createShareSheet({ platform: 'android', chooser, contentUriOf });

    const answer = openShareSheet(cardUrl);
    close();

    await expect(answer).resolves.toBe('shared');
    expect(opened).toEqual([
      {
        contentUri: 'content://app.slovo.uk.FileSystemFileProvider/cached/slovo-word.png',
        mimeType: 'image/png',
        title: null,
      },
    ]);
  });

  it('opens the chooser with the Data export as a JSON file under its title', async () => {
    const { chooser, opened, close } = fakeAndroidChooser();
    const openShareSheet = createShareSheet({ platform: 'android', chooser, contentUriOf });

    const answer = openShareSheet(exportUrl, 'Мої дані');
    close();

    await expect(answer).resolves.toBe('shared');
    expect(opened).toEqual([
      {
        contentUri: 'content://app.slovo.uk.FileSystemFileProvider/cached/slovo-data.json',
        mimeType: 'application/json',
        title: 'Мої дані',
      },
    ]);
  });

  it('answers only once the chooser closed, so the file outlives the share', async () => {
    const { chooser, close } = fakeAndroidChooser();
    const openShareSheet = createShareSheet({ platform: 'android', chooser, contentUriOf });

    let answered = false;
    const answer = openShareSheet(exportUrl, 'Мої дані').then(() => {
      answered = true;
    });
    await Promise.resolve();
    expect(answered).toBe(false);

    close();
    await answer;
    expect(answered).toBe(true);
  });
});
