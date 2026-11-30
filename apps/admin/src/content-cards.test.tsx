import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const REPORT = FIXTURES.content.report;

test('Контент counts the records per kind and how much of the Words every voice has recorded', async () => {
  server.use(
    override('content.report', () => ({
      ...REPORT,
      report: {
        ...REPORT.report,
        words: 10,
        idioms: 3,
        corrections: 2,
        // Two voices over ten Words: five of the twenty Recordings are missing.
        media: {
          withoutRecording: [
            { narratorVoice: 'oksana', words: 5 },
            { narratorVoice: 'taras', words: 0 },
          ],
          awaitingRecording: 5,
          withoutIllustration: 0,
        },
      },
    })),
  );
  window.history.replaceState(null, '', '/admin/content?edition=uk');
  render(<Admin />);

  const kinds = within(await screen.findByRole('region', { name: 'Записи за видами' }));
  const count = async (name: string) =>
    (await kinds.findByText(name)).closest('li')?.textContent.replace(name, '');
  expect(await count('Слова')).toBe('10');
  expect(await count('Ідіоми')).toBe('3');
  expect(await count('Виправлення')).toBe('2');
  // The kinds the report does not count are read from their list.
  expect(await count('Поради')).toBe('1');

  const voicing = within(screen.getByRole('region', { name: 'Озвучка слів' }));
  expect(await voicing.findByText('75%')).toBeDefined();
  expect(voicing.getByText('в усіх 2 голосах · 5 слів чекають запису')).toBeDefined();
});
