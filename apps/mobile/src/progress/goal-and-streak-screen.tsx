import { pluralCount } from '@slovo/contracts';
import {
  BackHeader,
  NavigationRow,
  SegmentedControl,
  SettingsGroup,
  Stepper,
  SwitchRow,
  roleTextSize,
  space,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useSettings } from '../settings/settings';
import { useOpenScreen } from '../use-open-screen';
import { DAY_GOAL_STEPS, WEEK_GOAL_STEPS, onSteps, weeklyGoalOf, type GoalPer } from './goal-steps';
import { useSetDailyGoal, useSetWeeklyGoal, useXpLogState } from './xp-log';

const strings = editionStrings.settings.dailyGoal;
const plural = pluralCount(edition.locale);

/**
 * Settings › «Ціль і серія» (ADR 0244), in the place of «Ціль дня». The group
 * «Ціль»: «На день», «На тиждень» or «Без цілі», and for a goal its Words on
 * a − N + stepper, a Daily Goal from 5 to 100 by 5 and a Weekly Goal from 10
 * to 350 by 10, five days of the Daily Goal at first, with the line that
 * says what it asks. Each choice writes the goal into the XP log at once.
 * The group «Серія»: «Показувати серію», which hides the Streak while it
 * keeps counting, and, with Breaks on, the row to «Перерва».
 */
export function GoalAndStreakScreen() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();
  const openScreen = useOpenScreen();
  const inEffect = useEditionInEffect();
  const { current, update } = useSettings();
  const { dailyGoal, weeklyGoal } = useXpLogState();
  const setDailyGoal = useSetDailyGoal();
  const setWeeklyGoal = useSetWeeklyGoal();
  const per: GoalPer = dailyGoal !== null ? 'day' : weeklyGoal !== null ? 'week' : 'none';
  // The goals offered while another is in force: the last one set here, else the Edition's.
  const [dayGoal, setDayGoal] = useState(() =>
    onSteps(dailyGoal?.goal ?? edition.dailyGoals.highlighted, DAY_GOAL_STEPS),
  );
  const [weekGoal, setWeekGoal] = useState(() => weeklyGoal?.goal ?? weeklyGoalOf(dayGoal));
  const day = dailyGoal?.goal ?? dayGoal;
  const week = weeklyGoal?.goal ?? weekGoal;
  const textStyle = [typeStyle('noticeText', tokens), { color: colors.muted }];

  const choose = (next: GoalPer) => {
    if (next === 'day') setDailyGoal(day);
    else if (next === 'week') setWeeklyGoal(week);
    else setDailyGoal(null);
  };
  const step = (goal: number) => {
    if (per === 'day') {
      setDayGoal(goal);
      setDailyGoal(goal);
    } else {
      setWeekGoal(goal);
      setWeeklyGoal(goal);
    }
  };

  return (
    <SafeAreaView
      testID="daily-goal-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.title}
          back={{
            label: editionStrings.settings.title,
            testID: 'daily-goal-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="daily-goal-scroll"
        contentContainerStyle={styles.content}
      >
        <View style={styles.section}>
          {/* Set as the title of the settings group below: on its tighter line «ЦІЛЬ» lost its top. */}
          <Text
            {...roleTextSize('eyebrow')}
            {...voice}
            accessibilityRole="header"
            style={[typeStyle('eyebrow', tokens), styles.label, { color: colors.muted }]}
          >
            {strings.goalGroup}
          </Text>
          <SegmentedControl
            accessibilityLabel={strings.goalGroup}
            segments={[
              { value: 'day', label: strings.per.day, testID: 'daily-goal-per-day' },
              { value: 'week', label: strings.per.week, testID: 'daily-goal-per-week' },
              { value: 'none', label: strings.per.none, testID: 'daily-goal-none' },
            ]}
            selected={per}
            onSelect={choose}
          />
          {per !== 'none' && (
            <Stepper
              testID="daily-goal-words"
              accessibilityLabel={strings.stepper}
              fewerLabel={strings.fewer}
              moreLabel={strings.more}
              value={per === 'day' ? day : week}
              {...(per === 'day' ? DAY_GOAL_STEPS : WEEK_GOAL_STEPS)}
              onChange={step}
            />
          )}
          <Text {...voice} testID="daily-goal-line" style={textStyle}>
            {per === 'day'
              ? plural(strings.dayLine, day)
              : per === 'week'
                ? plural(strings.weekLine, week)
                : strings.noneLine}
          </Text>
        </View>
        <SettingsGroup title={strings.streakGroup}>
          <SwitchRow
            testID="daily-goal-show-streak"
            label={strings.showStreak}
            subtitle={strings.showStreakLine}
            value={current.streakShown}
            onChange={(streakShown) => {
              update({ streakShown });
            }}
          />
          {inEffect.isFeatureEnabled('streakBreak') && (
            <NavigationRow
              testID="daily-goal-break"
              label={strings.breakRow}
              subtitle={strings.breakLine}
              onPress={() => {
                openScreen('/settings/streak-break');
              }}
            />
          )}
        </SettingsGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[8] },
  // In line with the title of the settings group below.
  label: { paddingHorizontal: space[1] },
  section: { gap: space[3], paddingTop: space[2], paddingBottom: space[6] },
});
