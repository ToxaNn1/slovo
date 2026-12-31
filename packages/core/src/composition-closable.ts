import type { NotificationScheduling } from './notifications/notification-plan';
import type { Schedule } from './ports';
import type { UserState } from './user-state/user-state';

/**
 * The ports the composition writes through. Once it closes, a plan handed to
 * the device and a planning of the Game's offers tried again do nothing; a
 * write to the user state still goes through, the reader's own made by a
 * screen that still holds this composition, and `written` hears of each
 * write once it is applied, so the shell can read it again in the
 * composition open now. `close` cancels the tries waiting and resolves once
 * the writes and the plans under way end.
 */
export function closable({
  userState,
  alwaysHeld,
  neverHeld,
  scheduling,
  schedule,
  written,
}: {
  userState: UserState;
  /** The user state for a writer whose refused write is always held (`holdRefusedWrites`). */
  alwaysHeld: UserState;
  /** The user state for a writer whose refused write is never held (`holdRefusedWrites`). */
  neverHeld: UserState;
  scheduling?: NotificationScheduling;
  schedule?: Schedule;
  written?: () => void;
}): {
  userState: UserState;
  alwaysHeld: UserState;
  neverHeld: UserState;
  scheduling: NotificationScheduling | undefined;
  schedule: Schedule | undefined;
  /** Settles once the composition closes, so a request waiting to try again answers. */
  stopped: Promise<void>;
  close: () => Promise<void>;
} {
  let closed = false;
  let stop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const underWay = new Set<Promise<void>>();
  const waiting = new Set<() => void>();
  /** Runs `change` and keeps it under way until it ends. */
  function track(change: () => Promise<void>): Promise<void> {
    const done = change();
    underWay.add(done);
    const end = () => underWay.delete(done);
    done.then(end, end);
    return done;
  }
  /** Runs `change` unless the composition is closed, and keeps it under way until it ends. */
  function unlessClosed(change: () => Promise<void>): Promise<void> {
    if (closed) return Promise.resolve();
    return track(change);
  }
  /** The user state with each write kept under way until it ends, and told to `written` once applied. */
  const tracked = (state: UserState): UserState => ({
    ...state,
    write: (changes) =>
      track(async () => {
        await state.write(changes);
        written?.();
      }),
  });
  return {
    userState: tracked(userState),
    alwaysHeld: tracked(alwaysHeld),
    neverHeld: tracked(neverHeld),
    scheduling: scheduling && {
      ...scheduling,
      scheduler: {
        ...scheduling.scheduler,
        replacePlan: (plan) => unlessClosed(() => scheduling.scheduler.replacePlan(plan)),
      },
    },
    schedule:
      schedule &&
      ((run, delay) => {
        if (closed) return () => undefined;
        const cancel = schedule(() => {
          waiting.delete(cancel);
          run();
        }, delay);
        waiting.add(cancel);
        return () => {
          waiting.delete(cancel);
          cancel();
        };
      }),
    stopped,
    async close() {
      closed = true;
      stop();
      for (const cancel of waiting) cancel();
      waiting.clear();
      await Promise.allSettled(underWay);
    },
  };
}
