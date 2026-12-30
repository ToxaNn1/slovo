import { RARITIES } from '@slovo/contracts';
import {
  READER_NAME_AT_MOST,
  readerNameLength,
  type Account,
  type CalendarDay,
  type CalendarWeek,
  type LevelState,
  type ProgressState,
} from '@slovo/core';
import {
  paddedTypeStyle,
  ActiveDaysCalendar,
  BadgeShelf,
  BreakCard,
  Button,
  fill,
  FreezeRow,
  GoalCard,
  IconButton,
  LevelLadder,
  NameSheet,
  NextBadgeCard,
  ProfileCard,
  ProfileTabs,
  ScreenTitle,
  SettingsGroup,
  shortWordsHeld,
  space,
  StreakFreezeCard,
  TitledSheet,
  typeStyle,
  UndoToastProvider,
  useEdition,
  useTokens,
  useUndoToast,
  type ProfileCardLevel,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { badgeShelf, iconButton, profileScreen, roleSize, tabTitleTop } from '@slovo/ui/tokens';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccountInEffect, useSignedOut } from '../account/account';
import { useComposition } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { bestText, gameModeStrings } from '../game/game-modes';
import { MascotAs } from '../mascot-as';
import { type Opening, useSubscribed } from '../opening';
import { ShareCardSheet } from '../share/share-card-sheet';
import { useWordOfTheDayOn } from '../saved/word-of-the-day-archive';
import { useShell } from '../shell-value';
import { useShown } from '../shown-in-effect';
import { useOpenScreen } from '../use-open-screen';
import { listedBadges, useBadgeOpening, useBadgeStatus, type ListedBadge } from './badge-opening';
import { dayText } from './day-text';
import { useEditionInEffect } from '../edition/remote-switches';

const strings = editionStrings.settings.profile;

/** The Active Days calendar of each Progress state, read once per state. */
const calendars = new WeakMap<ProgressState, readonly CalendarWeek[]>();

/**
 * The Active Days calendar as of Progress's state: read from the Core once per
 * state, so a redraw that changes no Progress reads none. Read straight in the
 * render, React Compiler kept the first read for good: it sees no state in
 * `calendar()`.
 */
function calendarOf(progress: {
  readonly state: ProgressState;
  calendar(): readonly CalendarWeek[];
}): readonly CalendarWeek[] {
  const kept = calendars.get(progress.state);
  if (kept !== undefined) return kept;
  const weeks = progress.calendar();
  calendars.set(progress.state, weeks);
  return weeks;
}

/** The last 7 days of each Progress state, read once per state for the same reason. */
const lastWeeks = new WeakMap<ProgressState, readonly CalendarDay[]>();

/** The last 7 days as of Progress's state, as `calendarOf` reads the calendar. */
function lastWeekOf(progress: {
  readonly state: ProgressState;
  lastWeek(): readonly CalendarDay[];
}): readonly CalendarDay[] {
  const kept = lastWeeks.get(progress.state);
  if (kept !== undefined) return kept;
  const days = progress.lastWeek();
  lastWeeks.set(progress.state, days);
  return days;
}

/** The Profile's tabs under its card. */
type ProfileTab = 'badges' | 'streak';

/** How many Badges not earned yet «Ще попереду» shows; the Badges screen has them all. */
const AHEAD = 3;

/**
 * The Profile tab, as the boards of 28.12.2026 (`Uphone`): the title, the
 * card of the Level, the reader's name and the Streaks under the Mascot, and
 * two tabs. «Відзнаки»: the Badge nearest to earned, those earned, a few
 * ahead and the way to all of them, then the blocks the board does not draw,
 * each behind its Feature Switch: the Level ladder, the confirmed Entries by
 * rarity and each Game Mode's Best. «Серія»: the Active Days calendar, whose
 * day tapped shows its text in a toast, the Break card while a Break runs,
 * the Streak freezes, whose sheet explains them, and the goal. Under both,
 * the share of the Level and the offer to save progress while no one is
 * signed in.
 */
export function ProfileScreen() {
  return (
    <UndoToastProvider>
      <ProfileBlocks />
    </UndoToastProvider>
  );
}

/** The Profile's blocks, over the toasts their taps show. */
function ProfileBlocks() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();
  const composition = useComposition();
  const xp = useSubscribed(composition.xpLog, ({ state }) => state);
  const account = useAccountInEffect();
  const shown = useShown();
  const { shareCard } = useShell();
  const [tab, setTab] = useState<ProfileTab>('badges');
  const [sharing, setSharing] = useState(false);
  const { level } = xp;
  /** The day the Level was reached, `YYYY-MM-DD`, which its Share Card shows; none before the first Level. */
  const reachedOn =
    level !== undefined && level.level > 0
      ? composition.xpLog.reachedOn(xp.total - level.progress)
      : undefined;
  /** The Level's Share Card and its port, once there is a Level to share and the cards are shown. */
  const shared =
    shown.xpBar &&
    shown.progressShareCards &&
    shareCard !== undefined &&
    level !== undefined &&
    reachedOn !== undefined
      ? { subject: { level, date: reachedOn }, port: shareCard }
      : undefined;
  const share = () => {
    setSharing(true);
  };

  return (
    <SafeAreaView
      testID="profile"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        // The name sheet opens inside it, and a touch in a sheet reaches the scroll views around
        // it: left at 'never', this one took the first tap on «Зберегти» to close the keyboard (QA 10.12).
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {/* The Profile tab's head, as the board: the title, and the tile that opens Settings. */}
        <View style={styles.head}>
          <ScreenTitle>{strings.title}</ScreenTitle>
          <View style={styles.settings}>
            <IconButton
              testID="profile-settings"
              icon="settings"
              accessibilityLabel={editionStrings.settings.title}
              onPress={() => {
                router.push('/settings');
              }}
            />
          </View>
        </View>
        <Hero share={shared === undefined ? undefined : share} />
        {shown.xpBar && level === undefined && (
          <Text
            {...voice}
            testID="profile-total-xp"
            style={[typeStyle('profileText', tokens), styles.totalXp, { color: colors.ink }]}
          >
            {fill(strings.totalXp, { count: String(xp.total) })}
          </Text>
        )}
        <View style={styles.tabs}>
          <ProfileTabs<ProfileTab>
            tabs={[
              { id: 'badges', label: strings.tabs.badges },
              { id: 'streak', label: strings.tabs.streak },
            ]}
            open={tab}
            onOpen={setTab}
          />
        </View>
        <View style={styles.tab}>{tab === 'badges' ? <BadgesTab /> : <StreakTab />}</View>
        <View style={styles.foot}>
          {shared !== undefined && (
            <>
              <Button
                testID="profile-share-level"
                icon="share"
                label={strings.shareLevel}
                onPress={share}
              />
              {/* Mounted while closed, so it slides away; it builds its card only while open. */}
              <ShareCardSheet
                subject={shared.subject}
                kind="level"
                share={shared.port}
                visible={sharing}
                onClose={() => {
                  setSharing(false);
                }}
              />
            </>
          )}
          {account !== undefined && (
            <SaveProgressOffer
              opening={account}
              onSave={() => {
                router.push('/settings/account');
              }}
            />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const nameStrings = strings.readerName;

/** The Profile's card over what the reader has, and the sheet its name opens. */
function Hero({ share }: { share: (() => void) | undefined }) {
  const { count } = useEdition();
  const composition = useComposition();
  const xp = useSubscribed(composition.xpLog, ({ state }) => state);
  const progress = useSubscribed(composition.progress, ({ state }) => state);
  const name = useSubscribed(composition.readerName, ({ state }) => state);
  const shown = useShown();
  const nameShown = useEditionInEffect().isFeatureEnabled('readerName');
  const [naming, setNaming] = useState(false);
  return (
    <>
      <ProfileCard
        mascot={(width) => <MascotAs state="happy" width={width} />}
        level={shown.xpBar && xp.level !== undefined ? cardLevelOf(xp.level) : undefined}
        share={share === undefined ? undefined : { label: strings.shareLevel, onPress: share }}
        reader={
          nameShown
            ? {
                name,
                invitation: nameStrings.placeholder,
                accessibilityLabel: `${nameStrings.row}: ${name ?? nameStrings.empty}`,
                onPress: () => {
                  setNaming(true);
                },
              }
            : undefined
        }
        // The Streak shows under the stats sheet's rule: not while the reader hides the counters.
        streak={
          shown.stats?.streak === true
            ? {
                days: progress.streak,
                words: count(editionStrings.stats.streak, progress.streak),
                best: progress.bestStreak,
                bestWord: strings.record,
                bestLabel: count(strings.bestStreak, progress.bestStreak),
              }
            : undefined
        }
      />
      {nameShown && (
        <NameSheet
          visible={naming}
          title={nameStrings.title}
          placeholder={nameStrings.placeholder}
          submitLabel={nameStrings.save}
          cancelLabel={editionStrings.collections.nameSheet.cancel}
          counter={nameStrings.counter}
          max={READER_NAME_AT_MOST}
          lengthOf={(typed) => readerNameLength(typed.trim())}
          initialName={name}
          onSubmit={async (typed) => {
            const { kind } = await composition.readerName.change(typed);
            if (kind === 'tooLong')
              return fill(nameStrings.tooLong, { max: String(READER_NAME_AT_MOST) });
            setNaming(false);
            return undefined;
          }}
          onClose={() => {
            setNaming(false);
          }}
          failure="Could not keep the reader name"
          testID="reader-name"
        />
      )}
    </>
  );
}

/** The Level as the card shows it. Before the first Level the label holds the name alone, never «Рівень 0». */
function cardLevelOf({ level, name, progress, toNext }: LevelState): ProfileCardLevel {
  const xp = fill(strings.levelLeftXp, { left: String(toNext - progress) });
  return {
    chip: level > 0 ? fill(strings.levelChip, { level: String(level), name }) : name,
    fraction: progress / toNext,
    left: { text: fill(strings.levelLeft, { xp, next: String(level + 1) }), xp },
  };
}

/** A Badge not earned yet. */
type BadgeAhead = ListedBadge & { readonly earned: false };

/** How much of its way a Badge has come, 0 to 1; none while it waits for an easier one, as its mark is locked. */
const wayOf = ({ waits, progress: { current, target } }: BadgeAhead) =>
  waits ? 0 : Math.min(1, current / target);

/** The Badges not earned, the nearest to earned first; those as near keep the Edition's order. */
function badgesAhead(badges: readonly ListedBadge[]): readonly BadgeAhead[] {
  return badges
    .filter((badge): badge is BadgeAhead => !badge.earned)
    .sort((one, other) => wayOf(other) - wayOf(one));
}

/** «Відзнаки»: the next Badge, those earned, a few ahead and the way to them all, then the quieter blocks. */
function BadgesTab() {
  const router = useRouter();
  const composition = useComposition();
  const badges = useSubscribed(composition.badges, ({ state }) => state);
  const { level } = useSubscribed(composition.xpLog, ({ state }) => state);
  const confirmed = useSubscribed(composition.knowledge, ({ state }) => state.confirmed);
  const modes = useSubscribed(composition.game, ({ state }) => state.modes);
  const { onPress: open, opening } = useBadgeOpening();
  const { progressOf, statusOf } = useBadgeStatus();
  const shown = useShown();
  const inEffect = useEditionInEffect();
  const listed = listedBadges(badges);
  const earned = listed.filter((badge) => badge.earned);
  const [next, ...ahead] = badgesAhead(listed);
  const families = edition.badgeFamilies;
  const words = strings.badgeShelf;
  /** Under a Badge ahead: how far it has come, or that it is closed; no count while the reader hides them. */
  const aheadNote = (badge: BadgeAhead) =>
    shown.badgeCounts || wayOf(badge) === 0 ? statusOf(badge) : undefined;
  const onPress = (badge: ListedBadge) => {
    // The sheet draws the Badge's own progress, whichever comes first in the list.
    open(badges.find(({ id }) => id === badge.id) ?? badge);
  };
  return (
    <View>
      {next !== undefined && (
        <NextBadgeCard
          badge={next}
          families={families}
          label={words.next}
          note={shown.badgeCounts ? progressOf(next) : undefined}
          onPress={onPress}
        />
      )}
      {earned.length > 0 && (
        <BadgeShelf
          testID="profile-badges"
          heading={words.earned}
          count={
            shown.badgeCounts
              ? fill(editionStrings.settings.badges.earnedOf, {
                  earned: String(earned.length),
                  total: String(badges.length),
                })
              : undefined
          }
          badges={earned}
          families={families}
          noteOf={statusOf}
          onPress={onPress}
        />
      )}
      {ahead.length > 0 && (
        <BadgeShelf
          testID="profile-badges-ahead"
          heading={words.ahead}
          badges={ahead.slice(0, AHEAD)}
          families={families}
          noteOf={aheadNote}
          onPress={onPress}
        />
      )}
      {opening}
      <View style={styles.all}>
        <Button
          variant="neutral"
          testID="profile-all-badges"
          label={words.all}
          onPress={() => {
            router.push('/settings/badges');
          }}
        />
      </View>
      {shown.xpBar && level !== undefined && shown.levelLadder && (
        <View style={styles.section}>
          <ProfileLadder level={level} />
        </View>
      )}
      {inEffect.isFeatureEnabled('profileConfirmedByRarity') && (
        <View style={styles.section}>
          <SettingsGroup title={strings.confirmed}>
            {RARITIES.map((rarity) => (
              <Line
                key={rarity}
                testID={`profile-confirmed-${String(rarity)}`}
                text={fill(strings.confirmedOfRarity, {
                  rarity: String(rarity),
                  count: String(confirmed.byRarity[rarity]),
                })}
              />
            ))}
          </SettingsGroup>
        </View>
      )}
      {inEffect.isFeatureEnabled('profileGameBest') && modes.length > 0 && (
        <View style={styles.section}>
          <SettingsGroup title={strings.gameBest}>
            {modes.map(({ modeId, best }) => (
              <Line
                key={modeId}
                testID={`profile-best-${modeId}`}
                text={`${gameModeStrings(editionStrings.game.modes, modeId).title} — ${
                  best === undefined
                    ? strings.noGameBest
                    : bestText(best, editionStrings.game.modeBest)
                }`}
              />
            ))}
          </SettingsGroup>
        </View>
      )}
    </View>
  );
}

/** A row of a card: one line of words. */
function Line({ testID, text }: { testID: string; text: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...voice}
      testID={testID}
      style={[paddedTypeStyle('rowLabel', tokens), styles.row, { color: tokens.colors.ink }]}
    >
      {text}
    </Text>
  );
}

/** «Серія»: the calendar and its legend, the Break while one runs, the freezes and the goal. */
function StreakTab() {
  const tokens = useTokens();
  const { voice, count } = useEdition();
  const toast = useUndoToast();
  const composition = useComposition();
  const { dailyGoal } = useSubscribed(composition.xpLog, ({ state }) => state);
  const streakBreak = useSubscribed(composition.streakBreak, ({ state }) => state);
  const progress = useSubscribed(composition.progress, ({ state }) => state);
  // Progress makes a new state for each change it tells of, so each draws the calendar again.
  const weeks = useSubscribed(composition.progress, calendarOf);
  const shown = useShown();
  const inEffect = useEditionInEffect();
  const today = weeks.flat().find(({ state }) => state === 'today');
  /** The Lemma of today's Word of the Day, once the archive keeps it. */
  const todayWord = useWordOfTheDayOn(today?.date)?.row.title;
  return (
    <View style={styles.streakTab}>
      <ActiveDaysCalendar
        legend
        weeks={weeks}
        onDayText={
          inEffect.isFeatureEnabled('calendarDayLines')
            ? (message) => {
                toast({ message });
              }
            : undefined
        }
        todayWord={todayWord}
      />
      {shown.todayPending &&
        dailyGoal !== null &&
        !dailyGoal.met &&
        today?.state === 'today' &&
        !today.active && (
          <Text
            {...voice}
            testID="profile-today-pending"
            style={[typeStyle('profileText', tokens), { color: tokens.colors.ink }]}
          >
            {/* «1 з 10 слів» stays whole: no line ends on «з» or a number (QA 10.12). */}
            {shortWordsHeld(
              fill(count(strings.todayPending, dailyGoal.goal), { seen: String(dailyGoal.seen) }),
            )}
          </Text>
        )}
      {shown.breakCard && streakBreak.kind === 'running' && (
        <BreakCard
          testID="profile-break"
          streak={progress.streak}
          kicker={strings.breakCard.kicker}
          paused={fill(strings.breakCard.paused, { count: String(progress.streak) })}
          until={fill(strings.breakCard.until, { date: dayText(streakBreak.lastDay) })}
          strip={streakBreak.strip}
          next={fill(strings.breakCard.next, { date: dayText(streakBreak.nextStart) })}
        />
      )}
      {shown.streakFreezeCard && <Freezes />}
      {shown.todayPending && <Goal />}
    </View>
  );
}

/** The freezes held as a row; a tap opens the sheet that says what a freeze does and the days it saved. */
function Freezes() {
  const composition = useComposition();
  const progress = useSubscribed(composition.progress, ({ state }) => state);
  const lastWeek = useSubscribed(composition.progress, lastWeekOf);
  const [open, setOpen] = useState(false);
  const words = strings.freezeCard;
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <FreezeRow
        title={words.row}
        held={fill(words.rowHeld, { count: String(progress.freezesHeld) })}
        onPress={() => {
          setOpen(true);
        }}
      />
      <TitledSheet
        testID="profile-freeze-sheet"
        visible={open}
        title={words.row}
        cancelLabel={words.close}
        onClose={close}
      >
        <StreakFreezeCard
          testID="profile-freeze-card"
          held={progress.freezesHeld}
          streak={progress.streak}
          saved={progress.freezesUsed}
          days={lastWeek}
        />
      </TitledSheet>
    </>
  );
}

/** The goal in force, daily or weekly, with the Words seen of it; a tap opens «Ціль і серія». None, no card. */
function Goal() {
  const { count } = useEdition();
  const openScreen = useOpenScreen();
  const { dailyGoal, weeklyGoal } = useSubscribed(useComposition().xpLog, ({ state }) => state);
  const goal = dailyGoal ?? weeklyGoal;
  if (goal === null) return null;
  return (
    <GoalCard
      title={dailyGoal === null ? strings.goal.week : strings.goal.day}
      words={fill(count(strings.goal.words, goal.goal), { seen: String(goal.seen) })}
      seen={goal.seen}
      goal={goal.goal}
      onPress={() => {
        openScreen('/settings/daily-goal');
      }}
    />
  );
}

/** The offer to save progress while no one is signed in: its button, read with the reason to press it. */
function SaveProgressOffer({ opening, onSave }: { opening: Opening<Account>; onSave: () => void }) {
  if (!useSignedOut(opening)) return null;
  const { message, save } = editionStrings.feedNotices.saveProgress;
  return (
    <Button
      variant="neutral"
      testID="profile-save-progress"
      label={save}
      accessibilityHint={message}
      onPress={onSave}
    />
  );
}

/** The row of the Level names under the Level card, captioned by range of Levels (owner decisions 12, 16). */
function ProfileLadder({ level }: { level: LevelState }) {
  const { ladder } = strings;
  return (
    <LevelLadder
      testID="profile-ladder"
      rungs={level.ladder.map(({ name, band, state }) => ({
        name,
        state,
        first: band.first,
        caption:
          band.last === undefined
            ? fill(ladder.rangeFrom, { from: String(band.first) })
            : fill(ladder.range, { from: String(band.first), to: String(band.last) }),
      }))}
      tags={{ passed: ladder.passed, current: ladder.current, ahead: ladder.ahead }}
    />
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    // The title hangs from the tabs' one title line; the settings tile centres on its first line.
    alignItems: 'flex-start',
    gap: space[3],
    paddingTop: tabTitleTop,
    paddingBottom: profileScreen.headBottom,
  },
  settings: { marginTop: (roleSize('screenTitle').lineHeight - iconButton.side) / 2 },
  totalXp: { paddingTop: space[3] },
  tabs: { paddingTop: profileScreen.tabsTop },
  tab: { paddingTop: profileScreen.tabTop },
  streakTab: { gap: profileScreen.gap },
  all: { paddingTop: badgeShelf.allTop },
  foot: { gap: profileScreen.footGap, paddingTop: profileScreen.footTop },
  row: { paddingHorizontal: space[4], paddingVertical: space[3] },
  screen: { flex: 1 },
  content: { paddingHorizontal: space[5], paddingBottom: space[8] },
  section: { paddingTop: profileScreen.gap },
});
