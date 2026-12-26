import { AppConfigSchema, EditionStringsSchema, EditionTokensSchema } from '@slovo/contracts';
import { loadDecor, loadSeasonalMotifs, loadShippedEdition } from '@slovo/core';
import { designTokens } from '@slovo/ui';
import appConfig from 'slovo-app/config';

import { deviceActiveEdition } from './device-active-edition';
import { bundledEditions } from './registry';

/**
 * The id of the Edition this app run is for, chosen at launch and fixed for
 * the run (ADR 0065): every module reads the Edition in effect from here, and
 * the shell opens its one Shell for it.
 */
export const activeEditionId = deviceActiveEdition(bundledEditions);

/** The bundled files of the active Edition. */
export const activeEditionFiles = bundledEditions.files(activeEditionId);

const { config, strings, tokens, decor } = activeEditionFiles;

/** The active Edition as the build shipped it, validated by the Core at startup; the Shell gives the one in effect (ADR 0203). */
export const edition = loadShippedEdition(config);

const app = AppConfigSchema.parse(appConfig);

/** The app's name, bundle id and App Store Connect id, from the AppConfig: its store pages are named by them. */
export const appStore = {
  name: app.name,
  bundleId: app.bundleId,
  appStoreConnectAppId: app.appStoreConnectAppId,
} as const;

/** The App Group the app shares with its widget, from the AppConfig. */
export const appGroup = app.appGroup;

/** The app's one domain (ADR 0065), from the AppConfig: its web addresses live under `/<edition>/` paths. */
export const appDomain = app.domain;

/** The UI text of the Edition, in its language. */
export const editionStrings = EditionStringsSchema.parse(strings);

/** The Edition's own tokens file, with its Colour Sets and Word Fonts. */
export const editionTokenFile = EditionTokensSchema.parse(tokens ?? {});

/** The Edition's design tokens over the Core's neutral ones: its default look. */
export const editionTokens = designTokens(editionTokenFile);

/** The Edition's Decor over the Core's neutral Decor, slot by slot. */
export const editionDecor = loadDecor(decor);

/** The Edition's motifs per Season and per Holiday, or none when its Decor stays plain. */
export const seasonalMotifs = loadSeasonalMotifs(decor);
