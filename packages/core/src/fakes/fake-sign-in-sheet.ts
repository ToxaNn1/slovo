/** What a sheet's sign-in proves: the identity token, and the nonce for Apple. */
interface Proof {
  readonly idToken: string;
}

/** What a fake sign-in sheet answers when shown: the proof of a sign-in, or why there is none. */
type SheetAnswer<P extends Proof> =
  | ({ readonly ok: true } & P)
  | { readonly ok: false; readonly reason: 'cancelled' | 'offline' | 'unexpected' };

/**
 * The part the fake Apple and Google sign-in sheets share: each time it is
 * shown it answers what the test said next, in order, and cancels when the
 * test said nothing.
 */
export interface FakeSignInSheet<P extends Proof = Proof> {
  /** How many times the sheet was shown. */
  readonly shown: number;
  /** The next sheet signs the reader in with the proof. */
  readonly handsOut: (proof: P) => void;
  /** The reader dismisses the next sheet. */
  readonly cancels: () => void;
  /** The next sheet fails: it found no network, or something else went wrong. */
  readonly fails: (reason: 'offline' | 'unexpected') => void;
  /**
   * The next sheet stays up until the test calls the release it gives back;
   * then it answers what the test said next.
   */
  readonly holds: () => () => void;
  readonly signIn: () => Promise<SheetAnswer<P>>;
}

export function createFakeSignInSheet<P extends Proof = Proof>(): FakeSignInSheet<P> {
  const answers: SheetAnswer<P>[] = [];
  let shown = 0;
  let held: Promise<void> | undefined;
  return {
    get shown() {
      return shown;
    },
    handsOut(proof) {
      answers.push({ ok: true, ...proof });
    },
    cancels() {
      answers.push({ ok: false, reason: 'cancelled' });
    },
    fails(reason) {
      answers.push({ ok: false, reason });
    },
    holds() {
      let release: () => void = () => undefined;
      held = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
    async signIn() {
      shown += 1;
      const up = held;
      held = undefined;
      await up;
      return answers.shift() ?? { ok: false, reason: 'cancelled' };
    },
  };
}
