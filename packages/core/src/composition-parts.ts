import type { Analytics } from './analytics/analytics';
import type { Edition } from './edition/edition';
import type { OpenedEntry } from './feed/day-change';
import type { LocalDate } from './local-date';
import type { Clock, Random } from './ports';
import { createSubject, type Subject } from './subject';
import type { TextComparison } from './text/text-comparison';
import type { UserState } from './user-state/user-state';

/**
 * The named subjects the composition's modules link through, made before any
 * module opens. A subject's listeners follow in the order the modules open.
 */
export interface CompositionSubjects {
  readonly eligibility: Subject<void>;
  readonly seen: Subject<string>;
  readonly dayStarted: Subject<LocalDate>;
  readonly opened: Subject<OpenedEntry>;
  readonly dayTurned: Subject<LocalDate>;
  /** A turn to a new local day failed after `dayStarted`: `dayTurned` does not follow it. */
  readonly dayTurnFailed: Subject<void>;
  readonly returned: Subject<void>;
  /** The notification plan was made again, so the Reserved Words may have changed. */
  readonly planned: Subject<void>;
}

export function createCompositionSubjects(): CompositionSubjects {
  return {
    eligibility: createSubject(),
    seen: createSubject(),
    dayStarted: createSubject(),
    opened: createSubject(),
    dayTurned: createSubject(),
    dayTurnFailed: createSubject(),
    returned: createSubject(),
    planned: createSubject(),
  };
}

/** What every part of the composition opens over: the ports it shares, the Edition and the subjects. */
export interface CompositionSession {
  readonly edition: Edition;
  /** The user state, its writes stopped once the composition closes. */
  readonly userState: UserState;
  /**
   * The user state for what the Feed writes as the reader reads and as a local
   * day starts: a write the device refuses is held for the app run (ADR 0013).
   */
  readonly alwaysHeld: UserState;
  readonly clock: Clock;
  readonly random: Random;
  /** The Edition's text comparison, built once and handed to every module that compares text. */
  readonly comparison: TextComparison;
  readonly analytics: Analytics;
  readonly subjects: CompositionSubjects;
  /** Where an error goes that a part goes on past. */
  readonly reportError: (error: unknown) => void;
}
