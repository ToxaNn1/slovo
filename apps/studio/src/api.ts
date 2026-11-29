import {
  STUDIO_WRITE_HEADER,
  type SignIn,
  type StudioSession,
  StudioSessionSchema,
} from '@slovo/contracts/studio';

/** The studio's one way to its backend (ADR 0219): screens take it, tests pass the fake. */
export interface StudioApi {
  /** The owner's session, or null when the browser holds none. */
  session(): Promise<StudioSession | null>;
  /** Signs in with the owner's password: the session, or `wrong-password`. */
  signIn(input: SignIn): Promise<SignInResult>;
}

export type SignInResult =
  { kind: 'signed-in'; session: StudioSession } | { kind: 'wrong-password' };

/** The studio API over HTTP, under `/api` on the studio's own host. */
export function httpStudioApi(fetcher: typeof fetch = fetch): StudioApi {
  return {
    async session() {
      const response = await fetcher('/api/session', { credentials: 'same-origin' });
      if (response.status === 401) return null;
      if (!response.ok) throw new Error(`GET /api/session: ${String(response.status)}`);
      return StudioSessionSchema.parse(await response.json());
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
      return { kind: 'signed-in', session: StudioSessionSchema.parse(await response.json()) };
    },
  };
}

/** An in-memory studio API with one password, for tests and a backend-less look. */
export function fakeStudioApi({
  password,
  expiresAt = '2027-03-01T00:00:00.000Z',
  signedIn = false,
}: {
  password: string;
  expiresAt?: string;
  signedIn?: boolean;
}): StudioApi {
  let session: StudioSession | null = signedIn ? { expiresAt } : null;
  return {
    session: () => Promise.resolve(session),
    signIn(input) {
      if (input.password !== password) return Promise.resolve({ kind: 'wrong-password' });
      session = { expiresAt };
      return Promise.resolve({ kind: 'signed-in', session });
    },
  };
}
