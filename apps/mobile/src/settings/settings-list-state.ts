import type { Edition, XpLogState } from '@slovo/core';
import { useState } from 'react';
import { useRouter } from 'expo-router';

import { useAccountInEffect } from '@/account/account';
import { useComposition } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { useHiddenSummary } from '@/mix/hidden';
import { useMixSummary } from '@/mix/mix';
import { useRarityRange } from '@/mix/rarity-range';
import { useSubscribed } from '@/opening';
import { installedBuild } from '@/settings/installed-build';
import { usePrivacyRows } from '@/settings/privacy-screen';
import type { useSettings } from '@/settings/settings';
import { useShown } from '@/shown-in-effect';

/** What every group of the Settings list reads: the settings, the Edition in effect and the screen opener. */
export interface SettingsListBase {
  readonly current: ReturnType<typeof useSettings>['current'];
  readonly update: ReturnType<typeof useSettings>['update'];
  readonly edition: Edition;
  readonly openScreen: (href: string) => boolean;
}

/** The back button of the Settings header: shown while Settings opens from the Profile tab. */
export interface SettingsBack {
  readonly label: string;
  readonly testID: string;
  readonly onPress: () => void;
}

/** Opened from the Profile tab while the Profile is shown; otherwise Settings is the tab itself. */
export function useSettingsBack(edition: Edition): SettingsBack | undefined {
  const router = useRouter();
  return edition.isFeatureEnabled('profile')
    ? {
        label: editionStrings.tabs.profile,
        testID: 'settings-back',
        // Back to the Profile the label names, even when a link such as
        // `slovo://settings` opened Settings with nothing under it (app pass 07.12, A-08).
        onPress: () => {
          router.dismissTo('/settings/profile');
        },
      }
    : undefined;
}

/** The values the learning group draws beside and under its rows. */
export interface LearningRows {
  readonly range: ReturnType<typeof useRarityRange>['range'];
  readonly setRange: ReturnType<typeof useRarityRange>['setRange'];
  readonly mixSummary: string;
  readonly hiddenSummary: string;
  readonly questionnaireShown: boolean;
  /** The last day of a running Streak Break; undefined while none runs. */
  readonly breakLastDay: string | undefined;
}

/** What the learning group takes from the progress domain, which the Settings domain does not import. */
export interface LearningProgress {
  readonly dailyGoal: XpLogState['dailyGoal'];
  readonly weeklyGoal: XpLogState['weeklyGoal'];
  /** The last day of a running Streak Break as the progress screens say it; undefined while none runs. */
  readonly breakUntil: string | undefined;
}

export function useLearningRows(): LearningRows {
  const { range, setRange } = useRarityRange();
  const mixSummary = useMixSummary();
  const hiddenSummary = useHiddenSummary();
  const shown = useShown();
  const breakLastDay = useSubscribed(useComposition().streakBreak, ({ state }) =>
    state.kind === 'running' ? state.lastDay : undefined,
  );
  return {
    range,
    setRange,
    mixSummary,
    hiddenSummary,
    questionnaireShown: shown.questionnaire !== undefined,
    breakLastDay,
  };
}

/** The values the account group draws. */
export interface AccountRows {
  readonly accountOpening: ReturnType<typeof useAccountInEffect>;
  /** «Конфіденційність» has a row while it holds the privacy switch or the Data export. */
  readonly privacyShown: boolean;
  readonly build: ReturnType<typeof installedBuild>;
}

export function useAccountRows(): AccountRows {
  const accountOpening = useAccountInEffect();
  const privacyRows = usePrivacyRows();
  return {
    accountOpening,
    privacyShown: privacyRows.shareCounters || privacyRows.dataExport !== undefined,
    build: installedBuild(),
  };
}

/** «Скинути прогрес»: asked in a dialog, then the progress starts over. */
export interface ProgressResetAsk {
  readonly asking: boolean;
  readonly ask: () => void;
  readonly confirm: () => void;
  readonly cancel: () => void;
}

/** Takes the reset itself, `useResetProgress()` of the progress domain. */
export function useProgressResetAsk(resetProgress: () => void): ProgressResetAsk {
  const [asking, setAsking] = useState(false);
  return {
    asking,
    ask: () => {
      setAsking(true);
    },
    confirm: () => {
      setAsking(false);
      resetProgress();
    },
    cancel: () => {
      setAsking(false);
    },
  };
}
