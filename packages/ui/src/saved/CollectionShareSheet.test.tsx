import { CollectionShareSheet, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const copy = {
  title: 'Share a link',
  snapshot: 'As it was when shared.',
  copy: 'Copy the link',
  share: 'Share',
  cancel: 'Cancel',
};

async function renderSheet({
  canCopy = true,
  visible = true,
  busy,
}: { canCopy?: boolean; visible?: boolean; busy?: 'copy' | 'share' } = {}) {
  const onCopy = jest.fn();
  const onShare = jest.fn();
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CollectionShareSheet
          visible={visible}
          busy={busy}
          copy={copy}
          onCopy={canCopy ? onCopy : undefined}
          onShare={onShare}
          onClose={onClose}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return { onCopy, onShare, onClose };
}

describe('CollectionShareSheet', () => {
  it('shows its title and the snapshot line, with no link before one is asked for', async () => {
    await renderSheet();

    expect(screen.getByText('Share a link')).toBeOnTheScreen();
    expect(screen.getByText('As it was when shared.')).toBeOnTheScreen();
    expect(screen.queryByText(/slovoapp\.org/)).toBeNull();
  });

  it('copies on its copy button', async () => {
    const { onCopy, onShare } = await renderSheet();

    await fireEvent.press(screen.getByRole('button', { name: 'Copy the link' }));

    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onShare).not.toHaveBeenCalled();
  });

  it('opens the system Share on its second button', async () => {
    const { onCopy, onShare } = await renderSheet();

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onCopy).not.toHaveBeenCalled();
  });

  it('keeps the system Share alone when copying is not offered', async () => {
    await renderSheet({ canCopy: false });

    expect(screen.queryByRole('button', { name: 'Copy the link' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen();
  });

  it('closes on the cancel button', async () => {
    const { onClose } = await renderSheet();

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the copy button busy while the link is asked for, and both actions take no tap', async () => {
    const { onCopy, onShare } = await renderSheet({ busy: 'copy' });

    const copyButton = screen.getByRole('button', { name: 'Copy the link' });
    const shareButton = screen.getByRole('button', { name: 'Share' });
    expect(copyButton).toBeBusy();
    expect(shareButton).not.toBeBusy();
    expect(copyButton).toBeDisabled();
    expect(shareButton).toBeDisabled();
    await fireEvent.press(copyButton);
    await fireEvent.press(shareButton);

    expect(onCopy).not.toHaveBeenCalled();
    expect(onShare).not.toHaveBeenCalled();
  });

  it('keeps the share button busy while the link is asked for it', async () => {
    await renderSheet({ busy: 'share' });

    expect(screen.getByRole('button', { name: 'Share' })).toBeBusy();
    expect(screen.getByRole('button', { name: 'Copy the link' })).not.toBeBusy();
  });

  it('still closes on the cancel button while the link is asked for', async () => {
    const { onClose } = await renderSheet({ busy: 'share' });

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows nothing while it is not visible', async () => {
    await renderSheet({ visible: false });

    expect(screen.queryByText('As it was when shared.')).toBeNull();
  });
});
