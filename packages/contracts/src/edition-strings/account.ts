import { z } from 'zod';

import { TextSchema } from '../shared';
import { PluralSchema, templateOf } from './shared';

/**
 * The line under the field for each problem the Account can meet. The keys are
 * the problems the Core gives, so a problem without a line, or a line for a
 * problem the Core never gives, is refused. The line stays until the next
 * request, so no connection is said here too, not on the offline plate.
 */
const AccountProblemsSchema = z.strictObject({
  /** No email was typed, or only spaces; nothing was sent. */
  'no-email': TextSchema,
  /** The email is not an email; nothing was sent. */
  'invalid-email': TextSchema,
  /** The code is wrong. Takes `{count}`, the tries left, which picks the form. */
  'wrong-code': PluralSchema,
  /** The code ran out of time or was replaced by a newer one. */
  'code-expired': TextSchema,
  /** Every try of the code is spent; only a new code signs in. */
  'code-spent': TextSchema,
  /** No connection: the request found no server, or the server failed. */
  offline: TextSchema,
  /** A Sign-in code request got no answer in time: the code may be on its way (ADR 0227). */
  'maybe-sent': TextSchema,
  /** Too many requests, for this email or from this network, when the backend didn't say until when. */
  'too-many-requests': TextSchema,
  /** The backend refused the Google or Apple sign-in: the token didn't check, or the provider can't vouch for the email (ADR 0047). */
  refused: TextSchema,
  /** The backend answered what the request never expects, such as an Edition it doesn't serve. */
  unexpected: TextSchema,
});

/**
 * The status line under the email of the SLOVO ID screen: when the words were
 * last synced, or that a sync is running.
 */
const SyncStatusStringsSchema = z.strictObject({
  /** While a sync runs. */
  syncing: TextSchema,
  /** The last sync was today. Takes `{time}`, e.g. «14:05». */
  syncedToday: templateOf('time'),
  /** The last sync was another day of this year. Takes `{day}` and `{month}`. */
  syncedOn: templateOf('day', 'month'),
  /** The last sync was in another year. Takes `{day}`, `{month}` and `{year}`. */
  syncedOnInYear: templateOf('day', 'month', 'year'),
  /** While the Account refuses this device's changes because its records are at their limit. */
  stoppedTooManyRecords: TextSchema,
});

/**
 * The texts of the SLOVO ID screen, reached from a row in Settings. The row
 * and the screen carry the Account's name, the Edition config's `accountName`, so the strings hold
 * only the words around it.
 */
export const AccountStringsSchema = z.strictObject({
  /** The Settings row's value while the reader is signed out. */
  signedOut: TextSchema,
  /** The line under the screen's name while signed out: why to sign in (Sync between devices, progress kept). */
  whySignIn: TextSchema,
  /** The button that signs in with Google, above the email field, in the words of Google's branding rules (ADR 0047). */
  signInWithGoogle: TextSchema,
  /** The accessibility label of Apple's own button that signs in with Apple, after Google's, on iOS only (ADR 0047). */
  signInWithApple: TextSchema,
  /** The label of the email field. */
  emailLabel: TextSchema,
  /** The button that sends the Sign-in code. */
  sendCode: TextSchema,
  /** The label of the code field. */
  codeLabel: TextSchema,
  /** The divider above the email field, under the sign-in buttons. */
  orByEmail: TextSchema,
  /** The line under the email field when Apple's sheet fails otherwise than by a dismissal. */
  appleFailed: TextSchema,
  /** The line above the code cells. Takes `{email}`, the address the code went to. */
  codeSent: templateOf('email'),
  /** The button that sends a new code, once it may. */
  resend: TextSchema,
  /** The same button while the countdown runs. Takes `{count}`, the seconds left, which picks the form. */
  resendIn: PluralSchema,
  /** The button that goes back to the email field. */
  changeEmail: TextSchema,
  /** The label over the email once the reader is signed in. */
  signedInAs: TextSchema,
  signOut: TextSchema,
  signOutEverywhere: TextSchema,
  /** The status line of Sync, shown while signed in. */
  sync: SyncStatusStringsSchema,
  /** Deleting the Account: its button and the system alert behind it. */
  delete: z.strictObject({
    /** The destructive button. */
    button: TextSchema,
    /** The alert's title. */
    title: TextSchema,
    message: TextSchema,
    /** The alert's destructive button. */
    confirm: TextSchema,
    /** The alert's button that keeps the Account. */
    cancel: TextSchema,
  }),
  problems: AccountProblemsSchema,
  /** The line for too many requests when the backend said until when. Takes `{time}`, e.g. «14:05». */
  tooManyRequestsUntil: templateOf('time'),
});

/**
 * The sign-in email, which the backend sends in the language of the Edition
 * that asked for the code. Both texts take `{code}`, the six digits, and may
 * take `{name}`.
 */
export const EmailStringsSchema = z.strictObject({
  /** One line: the backend puts it in the mail's Subject header. */
  subject: templateOf('code').refine((text) => !/[\r\n]/.test(text), 'Expected one line'),
  /** The plain-text body. */
  body: templateOf('code'),
});
