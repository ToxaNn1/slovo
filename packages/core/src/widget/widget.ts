import {
  WIDGET_SNAPSHOT_FORMAT,
  type EditionStrings,
  type Entry,
  type SynonymRow,
  type Tip,
  type WidgetEntry,
  type WidgetSnapshot,
} from '@slovo/contracts';

import type { Collections } from '../saved/collections';
import type { EligibleOfKind, Entries, ShownEntry } from '../entries/entries';
import { buildEntryRow } from '../entries/entry-row';
import type { Favorites } from '../saved/favorites';
import type { AnyEntryCard } from '../feed/feed-card';
import type { Edition } from '../edition/edition';
import type { OwnWord, OwnWords } from '../own-words/own-words';
import type { Onboarding } from '../onboarding/onboarding';
import { notificationText } from '../notifications/notification-text';
import type { History } from '../saved/history';
import { dateKeyOf, localDateOf, todayDate } from '../local-date';
import type { ActiveDays } from '../progress/active-days';
import type { Progress } from '../progress/progress';
import type { XpLog } from '../progress/xp-log';
import type { UserState } from '../user-state/user-state';
import { readCountersShown } from '../settings/counters-shown';
import type { Clock, Random } from '../ports';
import { shuffled } from '../shuffled';
import { withoutStress } from '../entries/stress';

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
   * lock-screen widget is on.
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
}

/**
 * How many Eligible Entries the mode of all Entries carries. iOS stops a widget
 * that takes over about 30 MB, and reading the whole Language Pack (19 700
 * Entries, 10 MB) takes over 40; this many take about 5. The widget shows at
 * most 288 a day, and every write draws others.
 */
export const WIDGET_ALL_ENTRIES_LIMIT = 1000;

/** How many Own Words the mode of all Entries carries, a random draw of more, within `WIDGET_ALL_ENTRIES_LIMIT`. */
export const WIDGET_OWN_WORDS_LIMIT = 100;

/** The eligible Entries of a kind, or none when the kind as a whole is out. */
const entriesOf = (eligible: EligibleOfKind) => ('entries' in eligible ? eligible.entries : []);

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

/** The ids of at most `limit` of the entries, drawn at random and kept in their order. */
function drawn(eligible: readonly WidgetEntry[], limit: number, random: Random): string[] {
  const ids = eligible.map(({ id }) => id);
  if (ids.length <= limit) return ids;
  const kept = new Set(shuffled(ids, random).slice(0, limit));
  return ids.filter((id) => kept.has(id));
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
  entries: Entries;
  favorites: Favorites;
  collections: Collections;
  history: History;
  ownWords: Pick<OwnWords, 'shownIn'>;
  onboarding: Onboarding;
  progress: Pick<Progress, 'state'>;
  activeDays: Pick<ActiveDays, 'streakTomorrow'>;
  userState: Pick<UserState, 'read'>;
  xpLog: Pick<XpLog, 'state'>;
  clock: Clock;
  random: Random;
  opened: Widget['opened'];
}): Widget {
  return {
    async snapshot(strings) {
      if (!edition.isFeatureEnabled('widget')) return undefined;
      const eligible = await eligibleWidgetEntries(entries, strings);
      const eligibleIds = new Set(eligible.map(({ id }) => id));
      const onlyEligible = (kept: readonly { entryId: string }[]) =>
        kept.map(({ entryId }) => entryId).filter((id) => eligibleIds.has(id));
      const own = ownWords.shownIn('widget').map(widgetOwnWord);
      const drawnOwn = drawn(own, WIDGET_OWN_WORDS_LIMIT, random);
      const allEntries = [
        ...drawn(eligible, WIDGET_ALL_ENTRIES_LIMIT - drawnOwn.length, random),
        ...drawnOwn,
      ];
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
      ]);
      const seenOn = edition.isFeatureEnabled('wordOfTheDay')
        ? wordOfTheDaySeenOn(history, clock)
        : undefined;
      const counters = (await readCountersShown({ edition, userState })).widget;
      const streak = counters ? streakOf({ progress, activeDays, clock }) : undefined;
      const dailyGoal = counters ? dailyGoalOf({ xpLog, clock }) : undefined;
      return {
        format: WIDGET_SNAPSHOT_FORMAT,
        editionId: edition.id,
        writtenAt: clock.now().toISOString(),
        onboardingFinished: onboarding.state.status === 'finished',
        entries: [...eligible, ...own].filter(({ id }) => shownIds.has(id)),
        allEntries,
        favorites: keptFavorites,
        collections: keptCollections,
        ...(seenOn === undefined ? {} : { wordOfTheDaySeenOn: seenOn }),
        ...(streak === undefined ? {} : { streak }),
        ...(dailyGoal === undefined ? {} : { dailyGoal }),
        ...(edition.isFeatureEnabled('lockScreenWidget') ? { lockScreenWidget: true } : {}),
      };
    },
    opened,
  };
}

/**
 * Every Eligible Entry as the widget shows it, each once, Words, Corrections
 * and Idioms first, then Synonym Rows and Tips, each kind in the order
 * `eligible` gives. The Spotlight Snapshot shows its Entries the same way.
 */
export async function eligibleWidgetEntries(
  entries: Entries,
  strings: EditionStrings['notificationBody'],
): Promise<WidgetEntry[]> {
  const [words, corrections, idioms, { synonymRows, tips }] = await Promise.all([
    entries.eligibleOfKind('word'),
    entries.eligibleOfKind('correction'),
    entries.eligibleOfKind('idiom'),
    entries.eligible(),
  ]);
  const rowOrTipIds = [...synonymRows, ...tips];
  const read = await entries.getManyOfAnyKind(rowOrTipIds);
  // In the order `eligible` gives, whatever order the Language Pack reads them in.
  const rowsAndTips = rowOrTipIds.flatMap((id) => {
    const entry = read.get(id);
    return entry !== undefined && isRowOrTip(entry) ? [entry] : [];
  });
  return [
    ...[...entriesOf(words), ...entriesOf(corrections), ...entriesOf(idioms)].map(widgetEntry),
    ...rowsAndTips.map((entry) => widgetRowOrTip(entry, strings)),
  ];
}
