import type { Answer } from '../retry';

/**
 * Why the last request of the Account did not do what the reader asked.
 * `refused` is a Google or Apple sign-in the backend refused: the token was
 * not the provider's, had expired, was for another app or named an email
 * Google hasn't verified (ADR 0047). `maybe-sent` is a Sign-in code request
 * that got no answer in time: the backend may have sent the code (ADR 0227).
 */
export type AccountProblem =
  | 'offline'
  | 'no-email'
  | 'invalid-email'
  | 'wrong-code'
  | 'code-expired'
  | 'code-spent'
  | 'too-many-requests'
  | 'maybe-sent'
  | 'refused'
  | 'unexpected';

/** The actions of the reader that make a request of the server, by name. */
export type AccountRequest = keyof Pick<
  Account,
  | 'requestCode'
  | 'resendCode'
  | 'verifyCode'
  | 'signInWithGoogle'
  | 'signInWithApple'
  | 'signOutEverywhere'
  | 'delete'
>;

/** The requests that sign in through a provider's sheet. */
export type SheetSignIn = Extract<AccountRequest, 'signInWithGoogle' | 'signInWithApple'>;

/** The problems any request of the Account can show: the server out of reach, busy or unexpected. */
type RequestProblem = Extract<AccountProblem, 'offline' | 'too-many-requests' | 'unexpected'>;

/**
 * The Account on this device as it stands: signed out, a Sign-in code sent,
 * or signed in; beside it, the action of that status whose request is in
 * flight, if any, and the problem the last one of that status can show, if any.
 */
export type AccountState =
  | {
      readonly status: 'signed-out';
      readonly inFlight: SheetSignIn | 'requestCode' | undefined;
      readonly problem: RequestProblem | 'no-email' | 'invalid-email' | 'refused' | undefined;
      /** From when the backend takes the request again, known with `too-many-requests` when it said. */
      readonly tryAgainAt: Date | undefined;
    }
  | {
      readonly status: 'code-sent';
      /** The email the code went to, trimmed and in lower case. */
      readonly email: string;
      /** When another code can be sent. */
      readonly resendAt: Date;
      /** The tries the code has left, known once the server answered a wrong code. */
      readonly triesLeft: number | undefined;
      readonly inFlight: 'resendCode' | 'verifyCode' | undefined;
      readonly problem:
        RequestProblem | 'maybe-sent' | 'wrong-code' | 'code-expired' | 'code-spent' | undefined;
      /** From when the backend takes the request again, known with `too-many-requests` when it said. */
      readonly tryAgainAt: Date | undefined;
    }
  | {
      readonly status: 'signed-in';
      readonly email: string;
      readonly inFlight: 'signOutEverywhere' | 'delete' | undefined;
      readonly problem: RequestProblem | undefined;
    };

/**
 * The reader's Account («SLOVO ID») on this device, with every rule of
 * signing in, by a Sign-in code, with Google or with Apple, out and deleting it. While a
 * request of the reader is in flight no other starts, signing out aside. A request that fails with no answer or a server
 * error is tried again, at most 3 times, with backoff and jitter, but a
 * Sign-in code request: it is made once a tap, so a tap sends one code at
 * most (ADR 0227).
 * Whenever the server says the Session has ended, the device forgets
 * it and shows signed out, with no problem. Nothing here touches the user
 * state but the installed marker: the reader's words stay whatever happens to
 * the Account.
 */
export interface Account {
  /**
   * The Account as it stands. A change never edits it: it makes a new one and
   * tells the subscribers, so it stays the same object until something changes.
   */
  readonly state: AccountState;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /**
   * Sends a Sign-in code to the email, when signed out. The email is trimmed
   * and put in lower case, and nothing is sent when it is empty or not an email.
   * The request is made once, never tried again; one that gets no answer in
   * time goes on to the code as sent, with the problem `maybe-sent`.
   */
  requestCode(email: string): Promise<void>;
  /** Sends a new Sign-in code to the same email, 60 s after the last one at the earliest, once, as `requestCode`. */
  resendCode(): Promise<void>;
  /** Goes back from a Sign-in code sent to the email, signed out, to change it. */
  changeEmail(): void;
  /**
   * Signs in with the Sign-in code sent. A code that is not six digits is no
   * try: nothing is sent and nothing changes, so a wrong code always comes with
   * the tries left.
   */
  verifyCode(code: string): Promise<void>;
  /**
   * Signs in with Google, when signed out: shows Google's sheet and sends the
   * identity token it answers to the backend, which signs the email's one
   * Account in, whatever Sign-in method made it (ADR 0047). The sheet counts
   * as the request in flight. A sheet the reader cancels leaves the Account
   * as it was, with no problem; a refused token is the problem `refused`.
   */
  signInWithGoogle(): Promise<void>;
  /**
   * Signs in with Apple, when signed out, exactly as with Google: Apple's
   * sheet, then its identity token to the backend, which signs the email's
   * one Account in (ADR 0047); a cancelled sheet changes nothing, a refused
   * token is the problem `refused`.
   */
  signInWithApple(): Promise<void>;
  /**
   * Signs this device out at once, even offline, and tells the server; when
   * it can't, the next `refresh` tells it.
   */
  signOut(): Promise<void>;
  /** Ends every Session of the Account, this device's too. */
  signOutEverywhere(): Promise<void>;
  /**
   * Deletes the Account with every Session of it, for good. An Account with
   * Sign in with Apple first shows Apple's sheet again for a fresh
   * authorization code, which the backend revokes SLOVO at Apple with (App
   * Store Review Guideline 5.1.1(v)); the sheet counts as the request in
   * flight. A sheet the reader cancels keeps the Account, with no problem;
   * a device with no Apple sheet, or a sheet that fails, deletes without it.
   */
  delete(): Promise<void>;
  /**
   * Tells the server of the sign-outs it missed, and checks the Session with
   * it at most once an hour: a check that finds no server counts for nothing,
   * and offline the Session holds. The check is in the background, one at a
   * time: it shows nothing in flight, keeps the problem shown and holds back
   * no action of the reader; its answer changes nothing once the Session
   * ended on the way. The shell calls it when the app returns to the
   * foreground and when Settings opens.
   */
  refresh(): Promise<void>;
  /**
   * Makes the request of another module, such as Sync, with this device's
   * Session, and answers its answer; without a Session it makes none and
   * answers `undefined`. The Account's 401 rule holds for it: when it says
   * the Session has ended, the device forgets it and shows signed out, with
   * no problem, unless the Session ended on the way. It tries nothing again
   * and shows nothing in flight: the request is not the reader's.
   */
  withSession<A extends Answer>(request: (token: string) => Promise<A>): Promise<A | undefined>;
}

/**
 * The problem a failed request shows. A server that fails through every try
 * is out of reach, as when offline.
 */
export function problemOf<R extends AccountProblem>(
  reason: R | 'server-error' | 'no-answer',
): NoInfer<R> | 'offline' {
  return reason === 'server-error' || reason === 'no-answer' ? 'offline' : reason;
}

/**
 * From when the backend takes a request again: `now` and the seconds of a
 * `too-many-requests` that said; none for any other answer, or one that didn't.
 */
export function tryAgainAtOf(answer: { readonly reason: string }, now: Date): Date | undefined {
  if (answer.reason !== 'too-many-requests' || !('retryAfter' in answer)) return undefined;
  const { retryAfter } = answer;
  return typeof retryAfter === 'number' ? new Date(now.getTime() + retryAfter * 1000) : undefined;
}

export const signedOut: AccountState = {
  status: 'signed-out',
  inFlight: undefined,
  problem: undefined,
  tryAgainAt: undefined,
};

export const signedIn = (email: string): AccountState => ({
  status: 'signed-in',
  email,
  inFlight: undefined,
  problem: undefined,
});
