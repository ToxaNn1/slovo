/** What the tests of `changedOutside` share: two devices over one user state. */
import { openComposition, type Composition, type UserStatePort } from '../index';
import { createFakeNotificationScheduler, createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { trackChanges } from '../user-state/tracked-user-state';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** Twenty Words of the Category in the Mix. */
export const content = createMemoryContentPort({
  categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
  words: Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`)),
});

/**
 * A memory port whose next read of one prefix (a `list` of it, or a `get` of a key under it) can be held: the rows are taken
 * when it is called, as a store answers, and handed over only on `release`,
 * so a write made meanwhile is not among them.
 */
export function holdingPort(records: Map<string, string>) {
  const port = createMemoryUserStatePort(records);
  let held: { prefix: string; reached: () => void; release: Promise<void> } | undefined;
  /** The prefix whose next `list` fails, as a store that cannot be read. */
  let failing: string | undefined;
  const holding: UserStatePort = {
    ...port,
    async get(key) {
      const value = await port.get(key);
      const hold = held;
      if (hold !== undefined && key.startsWith(hold.prefix)) {
        held = undefined;
        hold.reached();
        await hold.release;
      }
      return value;
    },
    async list(prefix) {
      if (failing === prefix) {
        failing = undefined;
        throw new Error(`The store could not list ${prefix}`);
      }
      const rows = await port.list(prefix);
      const hold = held;
      if (hold?.prefix === prefix) {
        held = undefined;
        hold.reached();
        await hold.release;
      }
      return rows;
    },
  };
  return {
    port: holding,
    /** Fails the next `list` of `prefix`. */
    fail(prefix: string) {
      failing = prefix;
    },
    /** Holds the next `list` of `prefix`: `reached` settles once it is called, `release` hands it over. */
    hold(prefix: string) {
      let reached: () => void = () => undefined;
      let release: () => void = () => undefined;
      const reachedOnce = new Promise<void>((resolve) => {
        reached = resolve;
      });
      held = {
        prefix,
        reached,
        release: new Promise<void>((resolve) => {
          release = resolve;
        }),
      };
      return { reached: reachedOnce, release };
    },
  };
}

export const time = () => fakeClock('2026-10-14T08:00:00+03:00');

/** A composition of one app run over the port, as the app opens it; `tracked` keeps the changes for Sync, as a signed-in app does. */
export async function open(
  port: UserStatePort,
  random: number,
  clock: ReturnType<typeof time>,
  writeWidgetSnapshot?: (widget: Composition['widget']) => void,
  tracked = false,
): Promise<Composition> {
  const userState = await openUserState({ port });
  return openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: () => true,
      userSettingDefaults: {
        notificationTimes: ['09:00', '13:00', '19:00'],
        mix: { categoryIds: ['test'] },
      },
    }),
    userState: tracked ? trackChanges({ userState, clock: clock.clock }) : userState,
    clock: clock.clock,
    random: { next: () => random },
    scheduling: {
      scheduler: createFakeNotificationScheduler(),
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
      noWordToday: 'No word today',
    },
    ...(writeWidgetSnapshot === undefined ? {} : { writeWidgetSnapshot }),
  });
}

/**
 * The composition of this device over a port that can hold a read, and the
 * composition of another device over the same records, whose writes come
 * behind the first one's back, as a sync pull writes them.
 */
export async function twoDevices(
  writeWidgetSnapshot?: (widget: Composition['widget']) => void,
  { tracked = false }: { tracked?: boolean } = {},
) {
  const records = new Map<string, string>();
  const holding = holdingPort(records);
  const appTime = time();
  const app = await open(holding.port, 0.25, appTime, writeWidgetSnapshot, tracked);
  const otherTime = time();
  const other = await open(createMemoryUserStatePort(records), 0.75, otherTime, undefined, tracked);
  /** The other device shows the Feed's card (the first by default) long enough for it to be Seen. */
  const seeOnOther = async (card = 0) => {
    await other.feed.show(card);
    otherTime.advance(2000);
    await other.feed.show(undefined);
  };
  /** This device shows the Feed's card (the first by default) long enough for it to be Seen. */
  const seeOnApp = async (card = 0) => {
    await app.feed.show(card);
    appTime.advance(2000);
    await app.feed.show(undefined);
  };
  return {
    app,
    other,
    records,
    hold: (prefix: string) => holding.hold(prefix),
    fail: (prefix: string) => {
      holding.fail(prefix);
    },
    seeOnOther,
    seeOnApp,
  };
}
