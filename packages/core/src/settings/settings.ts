import type { TextSize, Theme } from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import { countersTurnOf, forgetUnsentCounters } from '../community-counters/counter-deltas';
import type { Edition } from '../edition/edition';
import type { Backend } from '../ports';
import { sharesStatistics, type StatisticsConsent } from '../statistics/statistics-consent';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** The user settings in effect. */
export interface UserSettings {
  readonly theme: Theme;
  /** The step on the three-step text size ladder a Word text starts from. */
  readonly textSize: TextSize;
  /** Whether haptics are on. */
  readonly vibration: boolean;
  /** Whether «Звуки» is on: the Interface sounds play while the `sounds` switch is in effect too. */
  readonly sounds: boolean;
  /**
   * Whether «Без лічильників» is on: XP, Level, Streak, celebrations, level
   * milestones and in-Game XP feedback are hidden while counting goes on
   * (ADR 0066).
   */
  readonly noCounters: boolean;
  /**
   * Whether «Показувати серію» is on: off, the Streak is hidden wherever the
   * reader sees it while it keeps counting (ADR 0244).
   */
  readonly streakShown: boolean;
  /** Whether Self-check hides the answer on an Entry card until the reader taps. */
  readonly selfCheck: boolean;
  /** Whether «Сезонний декор» is on: slots 1 and 2 of the Decor follow the local date. */
  readonly seasonalDecor: boolean;
  /**
   * Whether «Ділитися анонімною статистикою» is on: this device counts and
   * sends its Community Counters. Turning it off forgets what
   * waits to be sent. A reader the Statistics consent asks has it off until
   * they choose (ADR 0210).
   */
  readonly shareCounters: boolean;
  /**
   * Whether «Менше руху» is on: the app draws the calmer variant of every
   * animation, as it does when the system's Reduce Motion is on.
   */
  readonly reduceMotion: boolean;
  /**
   * The id of the Narrator Voice that reads: the reader's choice, else the
   * Edition's default. The Edition reads an id it no longer declares as its
   * default.
   */
  readonly narratorVoice: string;
  /**
   * The id of the Colour Set the app is drawn in: the reader's choice, else
   * the Edition's default. The app draws the default for an id the Edition no
   * longer declares.
   */
  readonly colorSet: string;
  /**
   * The id of the Word Font an Entry's headword is set in: the reader's
   * choice, else the Edition's default, which is also drawn for an id the
   * Edition no longer declares.
   */
  readonly wordFont: string;
  /**
   * The id of the Feed Background behind the Feed: the reader's choice, else
   * {@link NO_FEED_BACKGROUND}, which is also drawn for an id the Edition no
   * longer declares.
   */
  readonly feedBackground: string;
  /**
   * The id of the Feed Music that plays while the Feed is in sight: the
   * reader's choice, else {@link NO_FEED_MUSIC}, which also stands for an id
   * the Edition no longer declares.
   */
  readonly feedMusic: string;
}

/** The choice of no Feed Background, «Без фону», every Edition's default. */
export const NO_FEED_BACKGROUND = 'none';

/** The choice of no Feed Music, «Без музики», every Edition's default. */
export const NO_FEED_MUSIC = 'none';

/**
 * The settings an Edition sets the defaults of. The counters are shown until the
 * user hides them, Self-check is off until the user turns it on and Seasonal
 * Decor, sharing the Community Counters and «Звуки» are on until the user
 * turns them off, and «Менше руху» is off until the user turns it on, in
 * every Edition, so none of them has an Edition default.
 */
export type SettingsDefaults = Omit<
  UserSettings,
  | 'noCounters'
  | 'streakShown'
  | 'selfCheck'
  | 'seasonalDecor'
  | 'shareCounters'
  | 'sounds'
  | 'reduceMotion'
  | 'colorSet'
  | 'wordFont'
  | 'feedBackground'
  | 'feedMusic'
> &
  /** The Edition's first Colour Set and Word Font; without them, `default`, which draws its default look. */
  Partial<Pick<UserSettings, 'colorSet' | 'wordFont'>>;

/** The user's settings: their own choices over the Edition's defaults. */
export interface Settings {
  /** The settings in effect until the user chooses: the Edition's defaults and the Core's own. */
  readonly defaults: UserSettings;
  /** The settings in effect: what the user chose, else the Edition's default. */
  read(): Promise<UserSettings>;
  /** Keeps the user's choices and returns the settings now in effect. Only a value that differs is told. */
  update(changes: Partial<UserSettings>): Promise<UserSettings>;
  /**
   * Calls `listener` with the settings in effect after each write of a
   * setting, whoever wrote it: this `update`, the onboarding's Statistics
   * consent or a sync. Of two writes in a row, only the newer read is told.
   * Returns the call that stops it.
   */
  subscribe(listener: (settings: UserSettings) => void): () => void;
}

/** Light or dark: how the app is drawn right now. */
export type ColorScheme = 'light' | 'dark';

/**
 * The colour scheme to draw a Theme in. The System Theme follows the device's
 * appearance, and is light when the device doesn't report one.
 */
export function colorSchemeFor(
  theme: Theme,
  deviceAppearance: ColorScheme | undefined,
): ColorScheme {
  if (theme !== 'system') return theme;
  return deviceAppearance ?? 'light';
}

export function createSettings({
  userState,
  defaults,
  analytics,
  statisticsOff,
  consent,
}: {
  userState: UserState;
  defaults: SettingsDefaults;
  /** Where a changed setting is told (ADR 0068); turning sharing off stops it. Without it, nowhere. */
  analytics?: Pick<Analytics, 'track' | 'stop'>;
  /**
   * Where turning «Ділитися анонімною статистикою» from on to off sends its
   * one anonymous unit, with the Edition alone, while `statisticsOffCounter`
   * is on in effect (ADR 0163): the counters' transport, never Analytics. A
   * unit that fails is lost, never retried or queued. Without it, nowhere.
   */
  statisticsOff?: {
    readonly edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
    readonly backend: Pick<Backend, 'counters'>;
  };
  /**
   * The Statistics consent of this device (ADR 0210): «Ділитися анонімною
   * статистикою» is off for a reader to ask until they choose. Without it, no
   * one is asked.
   */
  consent?: StatisticsConsent | undefined;
}): Settings {
  const all: UserSettings = {
    ...defaults,
    noCounters: false,
    streakShown: true,
    selfCheck: false,
    seasonalDecor: true,
    shareCounters: consent?.asks() !== true,
    sounds: true,
    reduceMotion: false,
    colorSet: defaults.colorSet ?? 'default',
    wordFont: defaults.wordFont ?? 'default',
    feedBackground: NO_FEED_BACKGROUND,
    feedMusic: NO_FEED_MUSIC,
  };

  const keys: ReadonlySet<string> = new Set(
    [
      userStateRecords.theme,
      userStateRecords.textSize,
      userStateRecords.vibration,
      userStateRecords.sounds,
      userStateRecords.noCounters,
      userStateRecords.streakShown,
      userStateRecords.selfCheck,
      userStateRecords.seasonalDecor,
      userStateRecords.shareCounters,
      userStateRecords.reduceMotion,
      userStateRecords.narratorVoice,
      userStateRecords.colorSet,
      userStateRecords.wordFont,
      userStateRecords.feedBackground,
      userStateRecords.feedMusic,
    ].map(({ key }) => key),
  );

  async function read(): Promise<UserSettings> {
    return {
      theme: (await userState.read(userStateRecords.theme)) ?? all.theme,
      textSize: (await userState.read(userStateRecords.textSize)) ?? all.textSize,
      vibration: (await userState.read(userStateRecords.vibration)) ?? all.vibration,
      sounds: (await userState.read(userStateRecords.sounds)) ?? all.sounds,
      noCounters: (await userState.read(userStateRecords.noCounters)) ?? all.noCounters,
      streakShown: (await userState.read(userStateRecords.streakShown)) ?? all.streakShown,
      selfCheck: (await userState.read(userStateRecords.selfCheck)) ?? all.selfCheck,
      seasonalDecor: (await userState.read(userStateRecords.seasonalDecor)) ?? all.seasonalDecor,
      shareCounters: await sharesStatistics(userState, consent),
      reduceMotion: (await userState.read(userStateRecords.reduceMotion)) ?? all.reduceMotion,
      narratorVoice: (await userState.read(userStateRecords.narratorVoice)) ?? all.narratorVoice,
      colorSet: (await userState.read(userStateRecords.colorSet)) ?? all.colorSet,
      wordFont: (await userState.read(userStateRecords.wordFont)) ?? all.wordFont,
      feedBackground: (await userState.read(userStateRecords.feedBackground)) ?? all.feedBackground,
      feedMusic: (await userState.read(userStateRecords.feedMusic)) ?? all.feedMusic,
    };
  }

  return {
    defaults: all,
    read,
    async update(changes) {
      const before = new Map<string, unknown>(Object.entries(await read()));
      // Every choice is written, an equal one too: its stamp lets the newer choice win on sync.
      const changed = Object.entries(changes).filter(
        ([setting, value]) => before.get(setting) !== value,
      );
      // Turning sharing off forgets the unsent changes in the counters' turn,
      // so a mark being counted is written first and forgotten with them.
      const inTurn =
        changes.shareCounters === false
          ? countersTurnOf(userState)
          : (write: () => Promise<void>) => write();
      await inTurn(async () =>
        userState.write(
          new Map([
            ...('theme' in changes ? userStateRecords.theme.change(changes.theme) : []),
            ...('textSize' in changes ? userStateRecords.textSize.change(changes.textSize) : []),
            ...('vibration' in changes ? userStateRecords.vibration.change(changes.vibration) : []),
            ...('sounds' in changes ? userStateRecords.sounds.change(changes.sounds) : []),
            ...('noCounters' in changes
              ? userStateRecords.noCounters.change(changes.noCounters)
              : []),
            ...('streakShown' in changes
              ? userStateRecords.streakShown.change(changes.streakShown)
              : []),
            ...('selfCheck' in changes ? userStateRecords.selfCheck.change(changes.selfCheck) : []),
            ...('seasonalDecor' in changes
              ? userStateRecords.seasonalDecor.change(changes.seasonalDecor)
              : []),
            ...('shareCounters' in changes
              ? userStateRecords.shareCounters.change(changes.shareCounters)
              : []),
            ...('reduceMotion' in changes
              ? userStateRecords.reduceMotion.change(changes.reduceMotion)
              : []),
            ...('narratorVoice' in changes
              ? userStateRecords.narratorVoice.change(changes.narratorVoice)
              : []),
            ...('colorSet' in changes ? userStateRecords.colorSet.change(changes.colorSet) : []),
            ...('wordFont' in changes ? userStateRecords.wordFont.change(changes.wordFont) : []),
            ...('feedBackground' in changes
              ? userStateRecords.feedBackground.change(changes.feedBackground)
              : []),
            ...('feedMusic' in changes ? userStateRecords.feedMusic.change(changes.feedMusic) : []),
            ...(changes.shareCounters === false ? await forgetUnsentCounters(userState) : []),
          ]),
        ),
      );
      if (changes.shareCounters === false) analytics?.stop();
      if (
        changes.shareCounters === false &&
        before.get('shareCounters') === true &&
        statisticsOff?.edition.isFeatureEnabled('statisticsOffCounter') === true
      ) {
        void statisticsOff.backend.counters
          .statisticsOff({ editionId: statisticsOff.edition.id })
          .catch(() => undefined);
      }
      for (const [setting, value] of changed) {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
          await analytics?.track('settingChanged', { setting, value }).catch(() => undefined);
      }
      return read();
    },
    subscribe(listener) {
      let reads = 0;
      return userState.watch((written) => {
        if (![...written].some((key) => keys.has(key))) return;
        const mine = ++reads;
        read().then(
          (settings) => {
            if (mine === reads) listener(settings);
          },
          () => undefined,
        );
      });
    },
  };
}
