import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/unbounded';
import './styles.css';

import { STUDIO_SESSION_DAYS } from '@slovo/contracts/studio';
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
  const { fakeHistoryApi } = await import('./features/history/history-api');
  const { sampleHistory, sampleDoneState } = await import('./features/history/sample-history');
  const { fakeMusicApi } = await import('./features/music/music-api');
  const { fakeFreestyleApi } = await import('./features/freestyle/freestyle-api');
  const freestyle = fakeFreestyleApi({ states: [sampleDoneState] });
  const made = await freestyle.createFreestyle({
    prompt: 'Рупор гортає словник і знаходить «бундючний»',
    seconds: 12,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'slovo',
    post: null,
  });
  if (made.kind === 'ready') await freestyle.requestFreestyleRender(made.item.freestyle.id, '9:16');
  const { fakePostApi } = await import('./features/post/post-api');
  const postDrafts = words.map((word, at) => ({
    wordId: word.wordId,
    rarity: at + 3,
    word: {
      word: word.lemma,
      stress: 1,
      pos: 'прикметник',
      meaning: word.definition,
      example: '«Він ходив бундючний, як індик.»',
      author: 'Іван Франко',
    },
  }));
  const post = fakePostApi({
    drafts: postDrafts,
    pick: { kind: 'ok', value: { cover: 'Слова, від яких тепліше.', words: postDrafts } },
  });
  const remembered = rememberedFakeSession();
  const api = fakeStudioApi({
    post,
    library: { ...fakeHistoryApi({ items: sampleHistory() }), ...fakeMusicApi() },
    freestyle,
    password: 'рупор',
    expiresAt: remembered ?? new Date(Date.now() + STUDIO_SESSION_DAYS * DAY_MS).toISOString(),
    signedIn: remembered !== null,
    generation: fakeGenerationApi({ words, write: sampleScenario }),
  });
  return {
    ...api,
    async signIn(input) {
      const result = await api.signIn(input);
      if (result.kind === 'signed-in') {
        try {
          localStorage.setItem(FAKE_SESSION_KEY, result.session.expiresAt);
        } catch {
          // Without storage the fake simply asks again next time.
        }
      }
      return result;
    },
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const FAKE_SESSION_KEY = 'studio-fake-session';

/** The fake keeps this device signed in like the real one does: until the session ends. */
function rememberedFakeSession(): string | null {
  try {
    const expiresAt = localStorage.getItem(FAKE_SESSION_KEY);
    return expiresAt !== null && Date.parse(expiresAt) > Date.now() ? expiresAt : null;
  } catch {
    return null;
  }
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
