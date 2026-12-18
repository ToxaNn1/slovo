import { scrubbed } from './personal-data';

/**
 * A copy of what went wrong with its message and stack scrubbed. An error
 * stays an error, so the log still shows where it came from.
 */
function withoutPersonalData(error: unknown): unknown {
  if (!(error instanceof Error)) return scrubbed(String(error));
  const copy = new Error(scrubbed(error.message));
  copy.name = error.name;
  if (error.stack !== undefined) copy.stack = scrubbed(error.stack);
  return copy;
}

/** Where a logged error goes past the device's log: crash reports, once they start. */
export type LoggedErrorReporter = (what: string, error: Error) => void;

let reporter: LoggedErrorReporter | undefined;

/**
 * Sends every error {@link logError} writes to `next` as well, already
 * scrubbed, or stops sending them with undefined. Crash reports call it once
 * at launch.
 */
export function reportLoggedErrorsTo(next: LoggedErrorReporter | undefined): void {
  reporter = next;
}

/**
 * Writes an error to the device's log, and to crash reports once they have
 * started. A release build keeps that log where anyone with the unlocked phone
 * and a Mac can read it, so the message and the error are scrubbed the way
 * crash reports are: no email, token, IP address or Sign-in code.
 */
export function logError(what: string, error: unknown): void {
  errorLogged = true;
  const scrubbedWhat = scrubbed(what);
  const scrubbedError = withoutPersonalData(error);
  console.error(scrubbedWhat, scrubbedError);
  reporter?.(
    scrubbedWhat,
    scrubbedError instanceof Error ? scrubbedError : new Error(String(scrubbedError)),
  );
}

let errorLogged = false;

/**
 * Whether an error was logged in this app run, so the app never asks for an
 * App Store rating after one (seo-004).
 */
export function errorLoggedThisRun(): boolean {
  return errorLogged;
}

/** Writes a warning to the device's log, scrubbed like {@link logError}. */
export function logWarning(what: string, error: unknown): void {
  console.warn(scrubbed(what), withoutPersonalData(error));
}
