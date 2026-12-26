import { Redirect } from 'expo-router';

import { useEditionInEffect } from '@/edition/remote-switches';
import { GoalAndStreakScreen } from '@/progress/goal-and-streak-screen';

/**
 * Settings › «Ціль і серія» (ADR 0244). With the `dailyGoal` or the `xpLog`
 * Feature Switch off in effect it leads back to Settings.
 */
export default function SettingsGoalAndStreak() {
  const edition = useEditionInEffect();
  if (!edition.isFeatureEnabled('dailyGoal') || !edition.isFeatureEnabled('xpLog'))
    return <Redirect href="/settings" />;
  return <GoalAndStreakScreen />;
}
