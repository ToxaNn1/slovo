import type { NotificationScheduling } from './notifications/notification-plan';
import type { Schedule } from './ports';
import type { UserState } from './user-state/user-state';

/**
 * The ports the composition writes through, made to do nothing once it
 * closes: a write, a plan handed to the device or a planning of the Game's
 * offers tried again. `close` cancels the tries waiting and resolves once the
 * writes and the plans under way end.
 */
export function closable({
  userState,
  scheduling,
  schedule,
}: {
  userState: UserState;
  scheduling?: NotificationScheduling;
  schedule?: Schedule;
}): {
  userState: UserState;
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
  /** Runs `change` unless the composition is closed, and keeps it under way until it ends. */
  function unlessClosed(change: () => Promise<void>): Promise<void> {
    if (closed) return Promise.resolve();
    const done = change();
    underWay.add(done);
    const end = () => underWay.delete(done);
    done.then(end, end);
    return done;
  }
  return {
    userState: { ...userState, write: (changes) => unlessClosed(() => userState.write(changes)) },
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
