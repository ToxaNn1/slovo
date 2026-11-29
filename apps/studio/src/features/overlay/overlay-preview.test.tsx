import { DEFAULT_OVERLAY } from '@slovo/contracts/studio';
import { render, waitFor } from '@testing-library/react';
import { Internals } from 'remotion';
import { expect, test } from 'vitest';

import { PlayerOverlayPreview } from './overlay-preview';

test('an overlay plays on Remotion’s player: the uploaded video under our logo', async () => {
  // Under NODE_ENV=test Remotion registers every media Sequence, but the Player
  // mounts the Sequence manager only for onTimelineSequenceChange: give it one.
  const { container } = render(
    <Internals.SequenceManagerProvider>
      <PlayerOverlayPreview
        sourceUrl="blob:http://localhost/кіт"
        source={{ seconds: 4, width: 720, height: 1280 }}
        overlay={{
          ...DEFAULT_OVERLAY,
          sticker: { mood: 'happy', place: { kind: 'corner', corner: 'bottom-left' } },
        }}
        size="4:5"
      />
    </Internals.SequenceManagerProvider>,
  );
  await waitFor(() => {
    expect(container.querySelector('video[src^="blob:http://localhost/кіт"]')).not.toBeNull();
  });
  expect(container.textContent).toContain('SLOVO');
  // Рупор's sticker: his 150×112 drawing.
  expect(container.querySelector('svg[viewBox="0 0 150 112"]')).not.toBeNull();
});
