import { render } from '@testing-library/react';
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
  const { findByText } = render(<PlayerPreview scenario={scenario} />);
  expect(await findByText('Варіант 1: кава')).toBeTruthy();
});
