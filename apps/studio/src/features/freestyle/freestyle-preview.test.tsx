import type { FreestyleVideo } from '@slovo/contracts/studio';
import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { FramePreview } from './freestyle-preview';

const video: FreestyleVideo = {
  module: SAMPLE_FREESTYLE_MODULE,
  seconds: 10,
  size: '9:16',
  screenshots: [],
  endCard: true,
  look: 'clean',
};

const frameOf = () => screen.getByTitle<HTMLIFrameElement>('Попередній перегляд');

test('the Player is a frame with scripts only, on the frame page, outside the page origin', () => {
  render(<FramePreview video={video} onError={() => undefined} />);
  const frame = frameOf();
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  expect(frame.getAttribute('src')).toBe('/freestyle-frame.html');
});

test('the frame gets the video once it is ready, and its errors reach the page', () => {
  const onError = vi.fn();
  render(<FramePreview video={video} onError={onError} />);
  const own = frameOf().contentWindow;
  if (own === null) throw new Error('no frame window');
  const post = vi.spyOn(own, 'postMessage').mockImplementation(() => undefined);

  window.dispatchEvent(new MessageEvent('message', { data: { kind: 'ready' }, source: own }));
  expect(post).toHaveBeenCalledWith({ kind: 'show', video }, '*');

  window.dispatchEvent(
    new MessageEvent('message', {
      data: { kind: 'error', error: 'x is not defined' },
      source: own,
    }),
  );
  expect(onError).toHaveBeenCalledWith('x is not defined');
});

test('messages from any other window or of any other shape are ignored', () => {
  const onError = vi.fn();
  render(<FramePreview video={video} onError={onError} />);
  const own = frameOf().contentWindow;
  if (own === null) throw new Error('no frame window');
  const post = vi.spyOn(own, 'postMessage').mockImplementation(() => undefined);

  window.dispatchEvent(new MessageEvent('message', { data: { kind: 'ready' }, source: window }));
  window.dispatchEvent(
    new MessageEvent('message', { data: { kind: 'error', error: 'чуже' }, source: window }),
  );
  window.dispatchEvent(new MessageEvent('message', { data: { kind: 'boom' }, source: own }));
  expect(post).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});
