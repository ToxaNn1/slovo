import {
  WIDGET_SNAPSHOT_FORMAT,
  type EditionStrings,
  type Entry,
  type SynonymRow,
  type Tip,
  type WidgetEntry,
  type WidgetSnapshot,
  type WidgetWish,
  type Word,
} from '@slovo/contracts';

import type { Collections } from '../saved/collections';
import type { EligibleOfKind, Entries, ShownEntry } from '../entries/entries';
import { buildEntryRow } from '../entries/entry-row';
import type { Favorites } from '../saved/favorites';
import type { AnyEntryCard } from '../feed/feed-card';
import type { Edition } from '../edition/edition';
import { isOwnWordId, type OwnWord, type OwnWords } from '../own-words/own-words';
import type { Onboarding } from '../onboarding/onboarding';
import { notificationText } from '../notifications/notification-text';
import type { History } from '../saved/history';
import { dateKeyOf, localDateOf, todayDate, weekNumber } from '../local-date';
import type { ActiveDays } from '../progress/active-days';
import type { Progress } from '../progress/progress';
import type { XpLog } from '../progress/xp-log';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { readCountersShown } from '../settings/counters-shown';
import type { Clock, Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import { withoutStress } from '../entries/stress';
import { drawn, drawnByCategory, WIDGET_ALL_ENTRIES_LIMIT } from './widget-draw';
import { widgetQuizOf } from './widget-quiz';

export { WIDGET_ALL_ENTRIES_LIMIT } from './widget-draw';
export { WIDGET_QUIZ_STOCK } from './widget-quiz';

/**
 * What the home-screen widget shows, decided by the Core, so the widget holds
 * no rule of its own, and what opening an Entry from it does.
 */
export interface Widget {
  /**
   * The Widget Snapshot of the user state as it is now, for the app to write
   * into the App Group: every Widget Mode with only Eligible Entries in it, a
   * random `WIDGET_ALL_ENTRIES_LIMIT` of them at most in the mode of all Entries,
   * which the reader's Own Words join while «Де показувати» has them there,
   * and each of those Entries once, with its text ready to show:
   * a Synonym Row's and a Tip's in the Edition's `strings`, as their
   * notification reads. Pure data; the contracts serialize it. Nothing while
   * the widget's Feature Switch is off, by its effective value at the time of
   * the call: the app writes no new snapshot and the widget just stops
   * updating, with no placeholder. It carries the local date of
   * the newest Entry History keeps as Seen as the Word of the Day, in the
   * clock's time zone, while the Edition has the Word of the Day. It carries
   * the Streak, which the widget draws as its flame, while the widget's
   * Streak and statistics are on, with the Streak tomorrow keeps; «Без
   * лічильників» hides it, and under the same rule today's Daily Goal, which
   * the round lock-screen widget draws as a ring, once the reader set one. A
   * Word carries its first example for the large widget. It says whether the
   * lock-screen widget is on. Each part of the widget's package is there
   * only while its Feature Switch is on: that the buttons are on; the Word
   * Categories of Category mode, for which the draw gives every Word Category
   * its share; the stock of the Widget Quiz; and the Pinned Word, while it is
   * pinned, whatever the Mix and the Rarity Range, unless it is hidden or
   * retired.
   */
  snapshot(strings: EditionStrings['notificationBody']): Promise<WidgetSnapshot | undefined>;
  /**
   * Opens an Entry the widget showed, a Word, a Correction or an Idiom, by
   * the rule and the one write of an Entry opened from a notification (see
   * `Composition.openedFromNotification`): its Entry card once it is Seen, in
   * History and today is an Active Day. An Entry that isn't eligible or is
   * Seen already in the Cycle only makes today an Active Day. Nothing for an
   * id the Language Pack doesn't have: the Feed opens instead.
   */
  opened(entryId: string): Promise<AnyEntryCard | undefined>;
  /**
   * Applies the wishes the widget wrote, through Favorites: for each Entry
   * the wish with the latest `at` wins, the later in the list of two at one
   * instant; it adds the Entry when the reader wants it among the Favorites
   * and it isn't, and takes it out when they don't and it is. Applying the
   * same wishes again changes nothing, and no wish gives XP, knowledge or an
   * Active Day. The app writes the Widget Snapshot again afterwards.
   */
  applyWishes(wishes: readonly WidgetWish[]): Promise<void>;
  /**
   * Pins the Entry as the Pinned Word of this device for `PINNED_WORD_MS`
   * from now, in place of the one pinned before. Nothing while the Pinned
   * Word's Feature Switch is off or for an id the Language Pack doesn't have.
   */
  pin(entryId: string): Promise<void>;
  /** Unpins the Pinned Word, if there is one. */
  unpin(): Promise<void>;
  /**
   * The Pinned Word and the instant until which it stays pinned; none once
   * that instant came, and none while its Feature Switch is off.
   */
  pinned(): Promise<PinnedWord | undefined>;
}

/** The Entry pinned to the widgets and the instant until which it is. */
export interface PinnedWord {
  readonly entryId: string;
  readonly until: Date;
}

/** How long a Pinned Word stays pinned: 24 hours. */
export const PINNED_WORD_MS = 24 * 60 * 60 * 1000;

/** How many Own Words the mode of all Entries carries, a random draw of more, within `WIDGET_ALL_ENTRIES_LIMIT`. */
export const WIDGET_OWN_WORDS_LIMIT = 100;

/** The eligible Entries of a kind, or none when the kind as a whole is out. */
const entriesOf = (eligible: EligibleOfKind) => ('entries' in eligible ? eligible.entries : []);

const isWord = (entry: ShownEntry): entry is Word => entry.kind === 'word';

/**
 * An Entry as the widget shows it: what its row in a list leads with, then
 * its second line, and both as VoiceOver reads them, all as the Entry row
 * says them.
 */
function widgetEntry(entry: ShownEntry): WidgetEntry {
  const row = buildEntryRow(entry);
  const text = { headline: row.title, secondLine: row.secondLine, voiceOver: row.spoken };
  if (entry.kind !== 'word') return { kind: entry.kind, id: entry.id, ...text };
  // The large widget shows a Word's first example under its second line.
  const example = entry.examples[0]?.text;
  return { kind: 'word', id: entry.id, ...text, ...(example === undefined ? {} : { example }) };
}

/**
 * A Synonym Row or a Tip as the widget shows it: the title and the body its
 * notification would have, cut like a notification body, and both as VoiceOver
 * reads them. Notifications themselves carry Words only.
 */
function widgetRowOrTip(
  entry: SynonymRow | Tip,
  strings: EditionStrings['notificationBody'],
): WidgetEntry {
  const { title, body } = notificationText(entry, strings);
  return {
    kind: entry.kind,
    id: entry.id,
    headline: title,
    secondLine: body,
    voiceOver: `${withoutStress(title)}, ${withoutStress(body)}`,
  };
}

/** An Own Word as the widget shows it: the text as the reader wrote it over its meaning. */
function widgetOwnWord({ ownWordId, text, meaning }: OwnWord): WidgetEntry {
  return {
    kind: 'ownWord',
    id: ownWordId,
    headline: text,
    secondLine: meaning,
    voiceOver: `${withoutStress(text)}, ${meaning}`,
  };
}

const isRowOrTip = (entry: Entry): entry is SynonymRow | Tip =>
  entry.kind === 'synonymRow' || entry.kind === 'tip';

/**
 * The local date on which History last kept a Word of the Day Seen, or
 * nothing when it keeps none.
 */
function wordOfTheDaySeenOn(history: History, clock: Clock): string | undefined {
  const seen = history.list.find(({ wordOfTheDay }) => wordOfTheDay);
  return seen === undefined ? undefined : dateKeyOf(localDateOf(seen.seenAt, clock));
}

/** For each Entry the wishes name, whether the latest of them wants it among the Favorites. */
function latestWishes(wishes: readonly WidgetWish[]): Map<string, boolean> {
  const latest = new Map<string, { at: number; favorite: boolean }>();
  for (const { entryId, favorite, at } of wishes) {
    const instant = Date.parse(at);
    const known = latest.get(entryId);
    if (known === undefined || instant >= known.at) latest.set(entryId, { at: instant, favorite });
  }
  return new Map([...latest].map(([entryId, { favorite }]) => [entryId, favorite]));
}

type WidgetStreak = NonNullable<WidgetSnapshot['streak']>;
type WidgetDailyGoal = NonNullable<WidgetSnapshot['dailyGoal']>;

/** The Streak the widgets show, dated today, with the Streak tomorrow keeps. */
function streakOf({
  progress,
  activeDays,
  clock,
}: {
  progress: Pick<Progress, 'state'>;
  activeDays: Pick<ActiveDays, 'streakTomorrow'>;
  clock: Clock;
}): WidgetStreak {
  return {
    on: dateKeyOf(todayDate(clock)),
    days: progress.state.streak,
    // A missed day breaks the Streak only once it ends (ADR 0066).
    tomorrow: activeDays.streakTomorrow,
  };
}

/** Today's Daily Goal as the round lock-screen widget draws it, or none before the reader set one. */
function dailyGoalOf({
  xpLog,
  clock,
}: {
  xpLog: Pick<XpLog, 'state'>;
  clock: Clock;
}): WidgetDailyGoal | undefined {
  const today = xpLog.state.dailyGoal;
  if (today === null) return undefined;
  return { on: dateKeyOf(todayDate(clock)), seen: today.seen, goal: today.goal };
}

/**
 * The widget over the composition's Entries, Favorites, Collections, History
 * and onboarding. `opened` is the composition's step for an Entry opened from
 * outside the app, which a notification shares.
 */
export function createWidget({
  edition,
  comparison,
  entries,
  favorites,
  collections,
  history,
  ownWords,
  onboarding,
  progress,
  activeDays,
  userState,
  xpLog,
  clock,
  random,
  opened,
}: {
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  comparison: TextComparison;
  entries: Entries;
  favorites: Favorites;
  collections: Collections;
  history: History;
  ownWords: Pick<OwnWords, 'shownIn'>;
  onboarding: Onboarding;
  progress: Pick<Progress, 'state'>;
  activeDays: Pick<ActiveDays, 'streakTomorrow'>;
  userState: Pick<UserState, 'read' | 'write'>;
  xpLog: Pick<XpLog, 'state'>;
  clock: Clock;
  random: Random;
  opened: Widget['opened'];
}): Widget {
  async function pinned(): Promise<PinnedWord | undefined> {
    if (!edition.isFeatureEnabled('widgetPin')) return undefined;
    const kept = await userState.read(userStateRecords.widgetPinned);
    if (kept === undefined) return undefined;
    const until = new Date(Date.parse(kept.at) + PINNED_WORD_MS);
    return clock.now().getTime() < until.getTime() ? { entryId: kept.entryId, until } : undefined;
  }
  return {
    async snapshot(strings) {
      if (!edition.isFeatureEnabled('widget')) return undefined;
      const { words, ids, rows } = await eligibleForWidget(entries, strings);
      const eligibleIds = new Set(ids);
      const onlyEligible = (kept: readonly { entryId: string }[]) =>
        kept.map(({ entryId }) => entryId).filter((id) => eligibleIds.has(id));
      const seed = weekNumber(todayDate(clock));
      const own = ownWords.shownIn('widget').map(widgetOwnWord);
      const drawnOwn = drawn(
        own.map(({ id }) => id),
        seed,
        WIDGET_OWN_WORDS_LIMIT,
      );
      const limit = WIDGET_ALL_ENTRIES_LIMIT - drawnOwn.length;
      const byCategory = edition.isFeatureEnabled('widgetCategoryMode')
        ? drawnByCategory({ ids, words, categories: await entries.categories(), seed, limit })
        : undefined;
      const allEntries = [...(byCategory?.allEntries ?? drawn(ids, seed, limit)), ...drawnOwn];
      const pin = await pinned();
      // The reader chose it by hand, so the Mix and the Rarity Range don't take it away.
      const pinnedEntry = pin === undefined ? undefined : await entries.getChosen(pin.entryId);
      const pinnedShown =
        pinnedEntry === undefined || eligibleIds.has(pinnedEntry.id)
          ? []
          : [
              isRowOrTip(pinnedEntry)
                ? widgetRowOrTip(pinnedEntry, strings)
                : widgetEntry(pinnedEntry),
            ];
      const keptPin = pinnedEntry === undefined ? undefined : pin;
      const keptFavorites = onlyEligible(favorites.list);
      const keptCollections = collections.list.map(({ id, name }) => ({
        id,
        name,
        entryIds: onlyEligible(collections.entries(id)),
      }));
      const shownIds = new Set([
        ...allEntries,
        ...keptFavorites,
        ...keptCollections.flatMap(({ entryIds }) => entryIds),
        ...(keptPin === undefined ? [] : [keptPin.entryId]),
      ]);
      const eligible = await rows((id) => shownIds.has(id));
      const quiz = edition.isFeatureEnabled('widgetQuiz')
        ? widgetQuizOf({ words, shown: (id) => shownIds.has(id), comparison, random })
        : undefined;
      const seenOn = edition.isFeatureEnabled('wordOfTheDay')
        ? wordOfTheDaySeenOn(history, clock)
        : undefined;
      const shown = await readCountersShown({ edition, userState });
      const counters = shown.widget;
      const streak = shown.widgetStreak ? streakOf({ progress, activeDays, clock }) : undefined;
      const dailyGoal = counters ? dailyGoalOf({ xpLog, clock }) : undefined;
      return {
        format: WIDGET_SNAPSHOT_FORMAT,
        editionId: edition.id,
        writtenAt: clock.now().toISOString(),
        onboardingFinished: onboarding.state.status === 'finished',
        entries: [...eligible, ...pinnedShown, ...own.filter(({ id }) => shownIds.has(id))],
        allEntries,
        favorites: keptFavorites,
        collections: keptCollections,
        ...(seenOn === undefined ? {} : { wordOfTheDaySeenOn: seenOn }),
        ...(streak === undefined ? {} : { streak }),
        ...(dailyGoal === undefined ? {} : { dailyGoal }),
        ...(edition.isFeatureEnabled('lockScreenWidget') ? { lockScreenWidget: true } : {}),
        ...(edition.isFeatureEnabled('widgetButtons') ? { buttons: true } : {}),
        ...(byCategory === undefined ? {} : { categories: byCategory.categories }),
        ...(quiz === undefined ? {} : { quiz }),
        ...(keptPin === undefined
          ? {}
          : {
              pinned: {
                entryId: keptPin.entryId,
                until: keptPin.until.toISOString(),
                ...(favorites.has(keptPin.entryId) ? { favorite: true } : {}),
              },
            }),
      };
    },
    opened,
    async applyWishes(wishes) {
      for (const [entryId, favorite] of latestWishes(wishes)) {
        // An Own Word is no Entry, so Favorites never hold one.
        if (isOwnWordId(entryId) || favorite === favorites.has(entryId)) continue;
        if (favorite) await favorites.add(entryId);
        else await favorites.remove(entryId);
      }
    },
    async pin(entryId) {
      if (!edition.isFeatureEnabled('widgetPin')) return;
      if (!(await entries.getManyOfAnyKind([entryId])).has(entryId)) return;
      await userState.write(
        userStateRecords.widgetPinned.change({ entryId, at: clock.now().toISOString() }),
      );
    },
    unpin: () => userState.write(userStateRecords.widgetPinned.change(undefined)),
    pinned,
  };
}

/** The Eligible Entries the widget draws from, before any is written as the widget shows it. */
interface EligibleForWidget {
  /** Every Eligible Word. */
  readonly words: readonly Word[];
  /** The id of every Eligible Entry, in the order `eligibleWidgetEntries` tells. */
  readonly ids: readonly string[];
  /**
   * The Eligible Entries whose ids `shown` takes, as the widget shows them, in
   * the order of `ids`. Writing all of them, to show a thousand, held a slow
   * phone for half a second each time the app went to the background.
   */
  readonly rows: (shown: (id: string) => boolean) => Promise<WidgetEntry[]>;
}

async function eligibleForWidget(
  entries: Entries,
  strings: EditionStrings['notificationBody'],
): Promise<EligibleForWidget> {
  const [words, corrections, idioms, { synonymRows, tips }] = await Promise.all([
    entries.eligibleOfKind('word'),
    entries.eligibleOfKind('correction'),
    entries.eligibleOfKind('idiom'),
    entries.eligible(),
  ]);
  const read = [...entriesOf(words), ...entriesOf(corrections), ...entriesOf(idioms)];
  const rowOrTipIds = [...synonymRows, ...tips];
  return {
    words: entriesOf(words).filter(isWord),
    ids: [...read.map(({ id }) => id), ...rowOrTipIds],
    async rows(shown) {
      const shownIds = rowOrTipIds.filter(shown);
      const rowsAndTips = await entries.getManyOfAnyKind(shownIds);
      return [
        ...read.filter(({ id }) => shown(id)).map(widgetEntry),
        // In the order `eligible` gives, whatever order the Language Pack reads them in.
        ...shownIds.flatMap((id) => {
          const entry = rowsAndTips.get(id);
          return entry !== undefined && isRowOrTip(entry) ? [widgetRowOrTip(entry, strings)] : [];
        }),
      ];
    },
  };
}

/**
 * The Eligible Entries whose ids `shown` takes as the widget shows them, each
 * once, Words, Corrections and Idioms first, then Synonym Rows and Tips, each
 * kind in the order `eligible` gives. The Spotlight Snapshot shows its Entries
 * the same way.
 */
export async function eligibleWidgetEntries(
  entries: Entries,
  strings: EditionStrings['notificationBody'],
  shown: (id: string) => boolean,
): Promise<WidgetEntry[]> {
  return (await eligibleForWidget(entries, strings)).rows(shown);
}
