import type { SupportCode } from '@slovo/contracts';
import type {
  AnalyticsSink,
  Account,
  Backend,
  Clock,
  Composition,
  Edition,
  MistakeReports,
  FeedbackModule,
  openCounterSending,
  openRemoteSwitches,
  Random,
  ReaderPlace,
  Schedule,
  Settings,
  Sync,
  TrackedUserState,
  UserSettings,
  StatisticsConsent,
} from '@slovo/core';
import type { PackReader } from '@slovo/language-pack/reader';
import type { ShareSheetFormat, ShareSheetOutcome } from '@slovo/ui';
import { createContext, useContext, type ReactNode } from 'react';
import type { HostInstance } from 'react-native';

import type { LaunchPack } from './content-update/launch-pack';
import type { DeviceFacts } from './device/device-facts';
import type { ExactAlarm } from './notifications/exact-alarm';
import type { Opening } from './opening';
import type { StoredUserState } from './user-state/stored-user-state';

/** The remote Feature Switches over the Edition the app ships. */
export type EditionSwitches = Awaited<ReturnType<typeof openRemoteSwitches<Edition>>>;

/** The Core's sending of the Community Counters. */
export type CounterSending = Awaited<ReturnType<typeof openCounterSending>>;

/** What the Shell opens the device ports over: the device's own, or a test's fakes. */
export interface DeviceSources {
  readonly backend: Backend;
  readonly clock: Clock;
  readonly schedule: Schedule;
  readonly random: Random;
  readonly userState: Opening<StoredUserState>;
  /** The app version, platform and Update channel of the build, which the Rules target and the reports carry. */
  readonly device: DeviceFacts;
  /** Writes the Widget Snapshot for the device's widget, which the composition does after a read again that changed it (ADR 0237). */
  readonly writeWidgetSnapshot: (widget: Composition['widget']) => void;
}

/**
 * The one set of device ports every opening apart from the remote Feature
 * Switches opens over, built once by the Shell and named as the Core's
 * openings name them, so each takes it as it is.
 */
export interface DevicePorts extends Omit<DeviceSources, 'userState' | 'device'> {
  readonly userState: TrackedUserState;
  /**
   * The Edition in effect, remote switches included: the one of
   * the last change when read, and each of them reads the last answer
   * whenever it is asked.
   */
  readonly edition: Edition;
  /**
   * Where the Analytics events go, with the Install id and Variants they
   * carry (ADR 0068, 0089); none while the remote switches can't be opened.
   */
  readonly analytics?: AnalyticsSink;
  /** The Statistics consent of this phone, by its region (ADR 0210): every sender of statistics asks it. */
  readonly consent: StatisticsConsent;
}

/** The settings and those in effect when they opened. */
export interface OpenedSettings {
  readonly settings: Settings;
  readonly current: UserSettings;
}

/** Shares a Share Card drawn in `view`, named by what it shows, through the iOS share sheet. */
export type ShareCard = (
  view: HostInstance,
  fileName: string,
  format: ShareSheetFormat,
  onShared: () => void,
) => Promise<ShareSheetOutcome>;

/** A file handed to the system share window: its name, its text and the title the window shows. */
export interface SharedFile {
  readonly name: string;
  readonly text: string;
  readonly title: string;
}

/** Writes the file to the cache and hands it to the system share window (ADR 0135). */
export type ShareFile = (file: SharedFile) => Promise<'shared' | 'cancelled'>;

/**
 * What the shell opens once per app run and every screen shares:
 * each resource as its Opening, and the device's Share Card capture. One
 * value, built once (`createShell`) and handed down by `ShellProvider`; a
 * screen reads it with `useShell`, and a test hands a route one of its own.
 */
export interface Shell {
  /** The user state, which every other opening opens over. */
  readonly userState: Opening<TrackedUserState>;
  readonly settings: Opening<OpenedSettings>;
  readonly remoteSwitches: Opening<EditionSwitches>;
  readonly languagePack: Opening<LaunchPack<PackReader>>;
  readonly composition: Opening<Composition>;
  /**
   * The app run's one Reader's Place, which outlives each composition: the Feed's
   * screen tells and moves its pager by it, and the Dashboard and the links from
   * outside the app ask its landing on today's Word of the Day.
   */
  readonly readerPlace: ReaderPlace;
  /** Undefined when the Edition has no Account. */
  readonly account: Opening<Account> | undefined;
  /** Undefined when the Edition has no Account or no Sync. */
  readonly sync: Opening<Sync> | undefined;
  readonly mistakeReports: Opening<MistakeReports>;
  /** Feedback «Побажання», sent through its own queue as Mistake Reports are (ADR 0245). */
  readonly feedback: Opening<FeedbackModule>;
  /** The device's Support code, from its Install id, which «Допомога» shows (ADR 0245). */
  readonly supportCode: Opening<SupportCode>;
  readonly counterSending: Opening<CounterSending>;
  /** Undefined when the binary can't capture a view, so no share button shows. */
  readonly shareCard: ShareCard | undefined;
  /** Undefined when the binary has no file module, so no Data export row shows. */
  readonly shareFile: ShareFile | undefined;
  /**
   * Android's exact-alarm permission, always given before Android 12;
   * undefined on an iPhone and a binary without the module, so no «Точний час» row shows.
   */
  readonly exactAlarm: ExactAlarm | undefined;
}

const ShellContext = createContext<Shell | undefined>(undefined);

/** Hands the Shell to every screen under it. */
export function ShellProvider({ shell, children }: { shell: Shell; children: ReactNode }) {
  return <ShellContext value={shell}>{children}</ShellContext>;
}

/** The Shell of the app run, or the one a test hands its route. */
export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (shell === undefined) throw new Error('useShell needs a ShellProvider above it');
  return shell;
}
