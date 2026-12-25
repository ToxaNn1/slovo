import {
  colorSchemeFor,
  createAnalytics,
  createSettings,
  type AnalyticsSink,
  type Backend,
  type ColorScheme,
  type Edition,
  type Settings,
  type SettingsDefaults,
  type TrackedUserState,
  type UserSettings,
  type StatisticsConsent,
} from '@slovo/core';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { edition, editionTokenFile } from '../edition/edition';
import { logError } from '../diagnostics/log';
import { keep } from '../keep';
import { openOnce, useSubscribed, type Opening } from '../opening';
import { useShell, type OpenedSettings } from '../shell-value';

/** Makes native views (alerts, keyboards) follow the Theme too. */
function applyToNativeViews({ theme }: UserSettings): void {
  Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
}

const { theme, textSize, vibration, narratorVoice } = edition.userSettingDefaults;
const defaults: SettingsDefaults = {
  theme,
  textSize,
  vibration,
  narratorVoice,
  // The first Colour Set and Word Font are the Edition's defaults (`EditionTokensSchema`).
  colorSet: editionTokenFile.colorSets?.[0]?.id ?? 'default',
  wordFont: editionTokenFile.wordFonts?.[0]?.id ?? 'default',
};

/** The settings with those in effect, which native views follow from the start. */
function opened(settings: Settings, current: UserSettings): OpenedSettings {
  applyToNativeViews(current);
  return { settings, current };
}

/**
 * The settings, opened once per app run over the user state, before the
 * Language Pack, and reopened over it when it changes. The app still starts
 * when they can't be read, on their defaults.
 */
export function settingsOpening({
  userState,
  edition: inEffect,
  analytics,
  backend,
  consent,
  signedIn,
}: {
  userState: Opening<TrackedUserState>;
  /**
   * The Edition in effect, remote switches included, whose `analytics` gates a
   * changed setting's event and `statisticsOffCounter` the switch-off unit.
   */
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  /** Where a changed setting is told; nowhere while it can't be opened. */
  analytics: Opening<AnalyticsSink>;
  /** Where switching sharing off sends its one anonymous unit (ADR 0163). */
  backend: Pick<Backend, 'counters'>;
  /** The Statistics consent of this phone: the switch is off for a reader to ask until they choose (ADR 0210). */
  consent: StatisticsConsent;
  /** Whether the reader is signed in now, which a changed setting's event says (ADR 0225). */
  signedIn?: () => boolean;
}): Opening<OpenedSettings> {
  async function settingsOverUserState(): Promise<Settings> {
    const opened = await userState.opened();
    const sink = await analytics.opened().catch(() => undefined);
    return createSettings({
      userState: opened,
      defaults,
      analytics: createAnalytics({ edition: inEffect, userState: opened, sink, consent, signedIn }),
      statisticsOff: { edition: inEffect, backend },
      consent,
    });
  }
  return openOnce(
    async () => {
      const settings = await settingsOverUserState();
      return opened(settings, await settings.read());
    },
    {
      onError(error) {
        logError('Could not read the settings; using their defaults', error);
      },
      fallback: async () => {
        const settings = await settingsOverUserState();
        return opened(settings, settings.defaults);
      },
    },
  );
}

interface SettingsContextValue {
  readonly current: UserSettings;
  readonly update: (changes: Partial<UserSettings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

/**
 * Reads the user's settings before the app draws anything, so it never
 * flashes in the wrong Theme, and keeps every change in the user state.
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const opening = useSubscribed(useShell().settings, ({ state }) => state);
  /**
   * The settings in effect once the reader or another writer changed one,
   * over the settings changed; until then, and once the settings reopen,
   * those opened.
   */
  const [changed, setChanged] = useState<{ over: Settings; current: UserSettings }>();
  const opened = opening.status === 'ready' ? opening.value.settings : undefined;
  // A setting written elsewhere, such as the onboarding's Statistics consent, shows at once.
  useEffect(
    () =>
      opened?.subscribe((current) => {
        applyToNativeViews(current);
        setChanged({ over: opened, current });
      }),
    [opened],
  );

  // Nothing is drawn until the Theme is known.
  if (opening.status !== 'ready') return null;
  const { settings } = opening.value;
  const current = changed?.over === settings ? changed.current : opening.value.current;

  const first = opening.value.current;
  function update(changes: Partial<UserSettings>) {
    // Over the last change, so two updates in one event both hold; applying is idempotent.
    setChanged((last) => {
      const next = { ...(last?.over === settings ? last.current : first), ...changes };
      applyToNativeViews(next);
      return { over: settings, current: next };
    });
    void keep('the settings', settings.update(changes));
  }

  return <SettingsContext value={{ current, update }}>{children}</SettingsContext>;
}

/** The user settings in effect, and a way to change them. */
export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (value === undefined) throw new Error('useSettings needs a SettingsProvider above it');
  return value;
}

/** The colour scheme the app is drawn in: the Theme, or the device's appearance. */
export function useColorSchemeInEffect(): ColorScheme {
  const { theme } = useSettings().current;
  const device = useColorScheme();
  return colorSchemeFor(theme, device === 'light' || device === 'dark' ? device : undefined);
}

/**
 * The status bar's text for the Theme in effect: light over the dark Theme,
 * dark over the light one. Each screen sets it, as iOS asks the screen, so it
 * follows a Theme changed in Settings at once (QA 10.12).
 */
export function useStatusBarStyleInEffect(): 'light' | 'dark' {
  return useColorSchemeInEffect() === 'dark' ? 'light' : 'dark';
}
