import { render, waitFor } from '@testing-library/react';
import { Internals } from 'remotion';
import { expect, test } from 'vitest';

import { sampleScenario } from '../generation/sample-scenario';
import { PlayerPreview } from './scenarios-page';

test('a Scenario plays on Remotion’s player with its composition', async () => {
  const scenario = sampleScenario(
    {
      subject: { kind: 'idea', text: 'кава' },
      tone: 'auto',
      length: 'medium',
      format: 'auto',
      mascot: 'auto',
      notes: '',
      references: [],
    },
    0,
  );
  // Under NODE_ENV=test Remotion registers every media Sequence, but the Player
  // mounts the Sequence manager only for onTimelineSequenceChange: give it one.
  const { container } = render(
    <Internals.SequenceManagerProvider>
      <PlayerPreview scenario={scenario} />
    </Internals.SequenceManagerProvider>,
  );
  // Frame 0 of the shout: the word enters later, Рупор (his 150×112 drawing) is already there.
  await waitFor(() => {
    expect(container.querySelector('svg[viewBox="0 0 150 112"]')).not.toBeNull();
  });
});
