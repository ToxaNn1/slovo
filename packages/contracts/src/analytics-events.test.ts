import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_EVENT,
  ANALYTICS_EVENT_PROPERTIES,
  ANALYTICS_PROPERTY,
  ANALYTICS_READER_PROPERTIES,
  ANALYTICS_VARIANT_PREFIX,
} from './analytics-events';

const ENTRY = ['entryKind', 'rarity', 'categoryId'];

/**
 * The names on the wire, as PostHog stores them. A change here renames the
 * stored data: the admin's Аналітика would count nothing under the new name.
 */
describe('the Analytics event catalogue', () => {
  it('sends every event and property under its name as PostHog stores it', () => {
    expect(
      Object.entries(ANALYTICS_EVENT_PROPERTIES).map(([event, properties]) => [
        event,
        [...properties],
      ]),
    ).toEqual([
      ['seen', ENTRY],
      ['known', ENTRY],
      ['unknown', ENTRY],
      ['favoriteAdded', ENTRY],
      ['favoriteRemoved', ENTRY],
      ['pronunciationPlayed', [...ENTRY, 'narratorVoice']],
      ['wordHistoryOpened', ENTRY],
      ['screenViewed', ['screen']],
      ['subcategoryViewed', ['categoryId', 'subcategoryId']],
      ['freezeUsed', ['freezesHeld']],
      ['streakBroken', ['streak']],
      ['breakStarted', ['days']],
      ['gameStarted', ['mode']],
      ['gameFinished', ['mode', 'durationSeconds', 'right', 'played', 'status']],
      ['gameAbandoned', ['mode', 'durationSeconds', 'played']],
      ['pickAnswered', ['mode', 'entryId', 'options', 'chosen', 'right']],
      ['dailyCrosswordSolved', ['date', 'durationSeconds']],
      ['vocabularySizeFinished', ['estimate', 'madeUpTapped']],
      ['reviewAnswered', [...ENTRY, 'mark']],
      ['quickQuestionAnswered', [...ENTRY, 'right', 'mode']],
      ['moodChosen', ['mood']],
      ['moodUnpicked', ['mood']],
      ['moodSkipped', []],
      ['levelReached', ['level']],
      ['dailyGoalChanged', ['goal']],
      ['dailyGoalMet', ['goal']],
      ['onboardingStepViewed', ['step']],
      ['onboardingFinished', ['skipped']],
      ['questionnaireAnswered', ['question', 'answer']],
      ['badgeEarned', ['badge']],
      ['shareCardShared', ['card']],
      ['shareCardSaved', ['card', 'format']],
      ['notificationOpened', ['kind']],
      ['laterQuestionAnswered', ['question', 'answer']],
      ['signedIn', ['method']],
      ['settingChanged', ['setting', 'value']],
      ['sessionStarted', []],
      ['sessionEnded', ['durationSeconds']],
      ['controlTapped', ['screen', 'control']],
      ['featureUsed', ['feature']],
      ['searchNoResult', ['queryLength']],
      ['ownWordAdded', []],
      ['ownWordDeleted', []],
      ['notificationPermissionAnswered', ['granted']],
      ['npsAnswered', ['score']],
      ['weeklySnapshot', ['streak', 'level', 'favorites', 'collections', 'known']],
      ['appOpened', ['entryPoint']],
    ]);
    expect([...ANALYTICS_READER_PROPERTIES]).toEqual(['edition', 'signedIn', 'platform']);
    expect(ANALYTICS_VARIANT_PREFIX).toBe('variant_');
  });

  it('names each event and property by its own name', () => {
    expect(Object.keys(ANALYTICS_EVENT)).toEqual(Object.keys(ANALYTICS_EVENT_PROPERTIES));
    for (const [key, name] of Object.entries(ANALYTICS_EVENT)) expect(name).toBe(key);
    for (const [key, name] of Object.entries(ANALYTICS_PROPERTY)) expect(name).toBe(key);
    const used = new Set<string>([
      ...Object.values(ANALYTICS_EVENT_PROPERTIES).flat(),
      ...ANALYTICS_READER_PROPERTIES,
    ]);
    expect(Object.keys(ANALYTICS_PROPERTY).filter((property) => !used.has(property))).toEqual([]);
  });
});
