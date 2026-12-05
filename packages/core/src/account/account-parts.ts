import type { AccountApi, Retried } from './account-api';
import type { DeviceSession } from './device-session';
import type { InFlightRequests } from './in-flight-request';
import type { UntoldSignOuts } from './untold-sign-outs';

/** The parts of the Account that its actions share, wired by `openAccount`. */
export interface AccountParts {
  readonly api: AccountApi;
  readonly retried: Retried;
  readonly session: DeviceSession;
  readonly signOuts: UntoldSignOuts;
  readonly flight: InFlightRequests;
}
