import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/unbounded';
import './styles.css';

import { createBrowserHistory } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { httpStudioApi, type StudioApi } from './api';
import { Studio } from './studio';
import { followSystemTheme } from './theme';

/** `?fake` on the dev server: the studio on the in-memory API, password «рупор». */
async function chooseApi(): Promise<StudioApi> {
  if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('fake')) {
    return httpStudioApi();
  }
  const { fakeStudioApi } = await import('./api');
  const { fakeGenerationApi } = await import('./features/generation/generation-api');
  const { sampleScenario } = await import('./features/generation/sample-scenario');
  const words = [
    {
      wordId: 'w1',
      lemma: 'бундючний',
      definition: 'Пихатий, зарозумілий; який тримається гордовито.',
      lastVideoAt: '2026-10-02T09:00:00.000Z',
    },
    { wordId: 'w2', lemma: 'бурштин', definition: 'Скам’яніла смола хвойних.', lastVideoAt: null },
  ];
  return fakeStudioApi({
    password: 'рупор',
    generation: fakeGenerationApi({ words, write: sampleScenario }),
  });
}

followSystemTheme();
const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root');
const api = await chooseApi();
createRoot(root).render(
  <StrictMode>
    <Studio api={api} history={createBrowserHistory()} />
  </StrictMode>,
);
