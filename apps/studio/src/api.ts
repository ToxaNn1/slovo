import {
  STUDIO_WRITE_HEADER,
  type SignIn,
  type StudioSession,
  StudioSessionSchema,
} from '@slovo/contracts/studio';

import { parseAnswer } from './answer';

import {
  fakeGenerationApi,
  type GenerationApi,
  httpGenerationApi,
} from './features/generation/generation-api';
import { sampleScenario } from './features/generation/sample-scenario';
import {
  fakeFreestyleApi,
  type FreestyleApi,
  httpFreestyleApi,
} from './features/freestyle/freestyle-api';
import { fakeHistoryApi, httpHistoryApi } from './features/history/history-api';
import type { HistoryPageApi } from './features/history/history-page';
import { fakeMusicApi, httpMusicApi } from './features/music/music-api';
import { fakeOverlayApi, httpOverlayApi, type OverlayApi } from './features/overlay/overlay-api';
import { fakeRenderApi, httpRenderApi } from './features/render/render-api';

/** The owner's session: who may use the studio. */
export interface SessionApi {
  /** The owner's session, or null when the browser holds none. */
  session(): Promise<StudioSession | null>;
  /** Signs in with the owner's password: the session, or `wrong-password`. */
  signIn(input: SignIn): Promise<SignInResult>;
}

/** The studio's one way to its backend (ADR 0219): screens take it, tests pass the fake. */
export type StudioApi = SessionApi & GenerationApi & HistoryPageApi & OverlayApi & FreestyleApi;

export type SignInResult =
  { kind: 'signed-in'; session: StudioSession } | { kind: 'wrong-password' };

/** The studio API over HTTP, under `/api` on the studio's own host. */
export function httpStudioApi(fetcher: typeof fetch = fetch): StudioApi {
  return {
    ...httpSessionApi(fetcher),
    ...httpGenerationApi(fetcher),
    ...httpHistoryApi(fetcher),
    ...httpRenderApi(fetcher),
    ...httpMusicApi(fetcher),
    ...httpOverlayApi(fetcher),
    ...httpFreestyleApi(fetcher),
  };
}

function httpSessionApi(fetcher: typeof fetch): SessionApi {
  return {
    async session() {
      const response = await fetcher('/api/session', { credentials: 'same-origin' });
      if (response.status === 401) return null;
      if (!response.ok) throw new Error(`GET /api/session: ${String(response.status)}`);
      return parseAnswer(StudioSessionSchema, await response.json(), 'GET /api/session');
    },
    async signIn(input) {
      const response = await fetcher('/api/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', [STUDIO_WRITE_HEADER]: '1' },
        body: JSON.stringify(input),
      });
      if (response.status === 401) return { kind: 'wrong-password' };
      if (!response.ok) throw new Error(`POST /api/session: ${String(response.status)}`);
      return {
        kind: 'signed-in',
        session: parseAnswer(StudioSessionSchema, await response.json(), 'POST /api/session'),
      };
    },
  };
}

/**
 * An in-memory studio API with one password, for tests and a backend-less
 * look; each part can be swapped for a feature's own fake.
 */
export function fakeStudioApi({
  password,
  expiresAt = '2027-03-01T00:00:00.000Z',
  signedIn = false,
  generation = fakeGenerationApi({ write: sampleScenario }),
  library = { ...fakeHistoryApi({ items: [] }), ...fakeRenderApi(), ...fakeMusicApi() },
  overlay = fakeOverlayApi(),
  freestyle = fakeFreestyleApi(),
}: {
  password: string;
  expiresAt?: string;
  signedIn?: boolean;
  generation?: GenerationApi;
  library?: HistoryPageApi;
  overlay?: OverlayApi;
  freestyle?: FreestyleApi;
}): StudioApi {
  let session: StudioSession | null = signedIn ? { expiresAt } : null;
  return {
    ...library,
    ...overlay,
    ...freestyle,
    ...generation,
    session: () => Promise.resolve(session),
    signIn(input) {
      if (input.password !== password) return Promise.resolve({ kind: 'wrong-password' });
      session = { expiresAt };
      return Promise.resolve({ kind: 'signed-in', session });
    },
  };
}
