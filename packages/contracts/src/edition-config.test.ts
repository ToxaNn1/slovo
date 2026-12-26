import { describe, expect, it } from 'vitest';

import {
  DailyGoalsSchema,
  EditionConfigSchema,
  featureSwitchStates,
  NarratorVoicesSchema,
  NarratorVoiceSampleSchema,
  OnboardingNotificationTimesSchema,
  UserSettingDefaultsConfigSchema,
} from './edition';
import { FEATURE_SWITCHES } from './feature-switch-catalogue';
import { issuesOf, repoJson } from './test-support';

/** The Ukrainian Edition's own config, the valid shape every case below changes one thing of. */
const edition = repoJson('editions/uk/edition.json');

/** The same config as read, for the parts a case changes. */
const config = EditionConfigSchema.parse(edition);

type Row = Record<string, unknown>;

/** The config's list under `field`, copied. */
function listOf(field: string): Row[] {
  const list = edition[field];
  if (!Array.isArray(list)) throw new Error(`the Edition has no list ${field}`);
  return list.map((item: Row) => ({ ...item }));
}

/** The Edition config's issues with `changes` over the Ukrainian Edition. */
function configIssues(changes: Row) {
  return issuesOf(EditionConfigSchema, { ...edition, ...changes });
}

describe('the Edition config', () => {
  it('reads the Ukrainian Edition', () => {
    expect(configIssues({})).toEqual([]);
  });

  it('refuses a Badge of a family it does not declare', () => {
    const badges = listOf('badges');
    badges[1] = { ...badges[1], family: 'nowhere' };

    expect(configIssues({ badges })).toEqual(['badges.1.family: Unknown Badge family "nowhere"']);
  });

  it('refuses an option id twice in a question', () => {
    const { questionnaire } = config;
    const { level, selfRating } = questionnaire;

    expect(
      configIssues({
        questionnaire: { ...questionnaire, level: [...level, level[0]] },
      }),
    ).toEqual([
      `questionnaire.level.${String(level.length)}.id: Duplicate option id "${String(level[0]?.id)}"`,
    ]);
    expect(
      configIssues({
        questionnaire: { ...questionnaire, selfRating: [...selfRating, selfRating[0]] },
      }),
    ).toEqual([
      `questionnaire.selfRating.${String(selfRating.length)}.id: Duplicate option id "${String(selfRating[0]?.id)}"`,
    ]);
  });

  it('refuses a Category id twice, of Words or of Corrections', () => {
    const categories = listOf('categories');
    const corrections = listOf('correctionCategories');

    expect(configIssues({ categories: [...categories, categories[0]] })).toContain(
      `categories.${String(categories.length)}.id: Duplicate Category id "human-body"`,
    );
    expect(configIssues({ correctionCategories: [...corrections, corrections[0]] })).toEqual([
      `correctionCategories.${String(corrections.length)}.id: Duplicate Category id "conversation"`,
    ]);
  });

  it('refuses a Category requiring history that it does not have', () => {
    expect(configIssues({ categoriesRequiringHistory: ['human-body', 'nowhere'] })).toEqual([
      'categoriesRequiringHistory.1: Unknown Category id "nowhere"',
    ]);
  });

  it('refuses a group of an unknown Category, a Category in two groups or in none', () => {
    const groups = config.categoryGroups ?? [];
    const [first = { name: '', categories: [] }] = groups;

    expect(
      configIssues({
        categoryGroups: [
          { ...first, categories: [...first.categories, 'nowhere'] },
          ...groups.slice(1),
        ],
      }),
    ).toEqual([
      `categoryGroups.0.categories.${String(first.categories.length)}: Unknown Category id "nowhere"`,
    ]);
    expect(
      configIssues({
        categoryGroups: [
          { ...first, categories: [...first.categories, 'science'] },
          ...groups.slice(1),
        ],
      }),
    ).toEqual(['categoryGroups.1.categories.3: Category "science" is in two groups']);
    expect(
      configIssues({
        categoryGroups: [{ ...first, categories: first.categories.slice(1) }, ...groups.slice(1)],
      }),
    ).toEqual(['categoryGroups: Category "human-body" is in no group']);
  });

  it('reads a config without groups', () => {
    expect(configIssues({ categoryGroups: undefined })).toEqual([]);
  });

  it('takes a Category of Words or of Corrections as the pictogram of Curated collections', () => {
    expect(configIssues({ curatedCollectionPictogram: 'conversation' })).toEqual([]);
    expect(configIssues({ curatedCollectionPictogram: undefined })).toEqual([]);
    expect(configIssues({ curatedCollectionPictogram: 'nowhere' })).toEqual([
      'curatedCollectionPictogram: Unknown Category id "nowhere"',
    ]);
  });

  it('refuses an origin language code or a mood id twice', () => {
    const languages = listOf('originLanguages');
    const moods = listOf('moods');

    expect(configIssues({ originLanguages: [...languages, languages[0]] })).toEqual([
      `originLanguages.${String(languages.length)}.code: Duplicate origin language code "la"`,
    ]);
    expect(configIssues({ moods: [...moods, moods[0]] })).toEqual([
      `moods.${String(moods.length)}.id: Duplicate mood id "sleepy"`,
    ]);
  });

  it('refuses a Dashboard mood unknown, twice or without an effect line', () => {
    expect(configIssues({ dashboardMoods: ['energetic', 'joyful', 'nowhere'] })).toEqual([
      'dashboardMoods.2: Unknown mood id "nowhere"',
    ]);
    expect(configIssues({ dashboardMoods: ['energetic', 'joyful', 'energetic'] })).toEqual([
      'dashboardMoods.2: Duplicate mood id "energetic"',
    ]);
    expect(configIssues({ dashboardMoods: ['calm', 'joyful', 'sleepy'] })).toEqual([
      'dashboardMoods.2: The Dashboard mood "sleepy" has no effect line',
    ]);
  });

  it('refuses a default Mix of a Category it does not have', () => {
    const defaults = config.userSettingDefaults;
    const withMix = (mix: Row) => ({
      userSettingDefaults: { ...defaults, mix: { ...defaults.mix, ...mix } },
    });

    expect(
      configIssues(withMix({ categories: ['human-body'], correctionCategories: ['home'] })),
    ).toEqual([]);
    expect(configIssues(withMix({ categories: ['human-body', 'home'] }))).toEqual([
      'userSettingDefaults.mix.categories.1: Unknown Category id "home"',
    ]);
    expect(configIssues(withMix({ correctionCategories: ['human-body'] }))).toEqual([
      'userSettingDefaults.mix.correctionCategories.0: Unknown Category id "human-body"',
    ]);
  });

  it('refuses a widget background whose text is under 4.5:1 in contrast', () => {
    const palette = (parchment: Row) => ({
      widgetPalette: { ...config.widgetPalette, parchment },
    });

    expect(configIssues(palette({ background: '#FFFFFF', text: '#767676' }))).toEqual([]);
    expect(configIssues(palette({ background: '#767676', text: '#FFFFFF' }))).toEqual([]);
    expect(configIssues(palette({ background: '#000000', text: '#757575' }))).toEqual([]);
    expect(configIssues(palette({ background: '#FFFFFF', text: '#777777' }))).toEqual([
      'widgetPalette.parchment.text: Expected text at least 4.5:1 in contrast with its background (WCAG AA)',
    ]);
    expect(configIssues(palette({ background: '#000000', text: '#747474' }))).toHaveLength(1);
    expect(configIssues(palette({ background: '#000000', text: '#0A0A0A' }))).toHaveLength(1);
    expect(configIssues(palette({ background: '#FF0000', text: '#000000' }))).toEqual([]);
    expect(configIssues(palette({ background: '#00FF00', text: '#000000' }))).toEqual([]);
    expect(configIssues(palette({ background: '#0000FF', text: '#FFFFFF' }))).toEqual([]);
    expect(configIssues(palette({ background: '#0000FF', text: '#000000' }))).toHaveLength(1);
    expect(configIssues(palette({ background: '#FF0000', text: '#FFFFFF' }))).toHaveLength(1);
  });
});

describe('the Narrator Voices', () => {
  const voices = config.narratorVoices;

  it('reads the Edition’s voices', () => {
    expect(issuesOf(NarratorVoicesSchema, voices)).toEqual([]);
  });

  it('refuses a voice id twice', () => {
    expect(
      issuesOf(NarratorVoicesSchema, { ...voices, voices: [...voices.voices, voices.voices[1]] }),
    ).toEqual([
      `voices.${String(voices.voices.length)}.id: Expected each Narrator Voice id once, got oksana again`,
    ]);
  });

  it('refuses a default that is none of the voices', () => {
    expect(issuesOf(NarratorVoicesSchema, { ...voices, default: 'nobody' })).toEqual([
      'default: Expected one of the Narrator Voices, got nobody',
    ]);
  });

  it('takes a stressed syllable only among the syllables', () => {
    const sample = { word: voices.sample.word, syllables: ['за', 'гра', 'ва'], caption: 'ім.' };

    expect(issuesOf(NarratorVoiceSampleSchema, { ...sample, stressed: 2 })).toEqual([]);
    expect(issuesOf(NarratorVoiceSampleSchema, { ...sample, stressed: 3 })).toEqual([
      'stressed: Expected the stressed syllable to be one of the syllables',
    ]);
  });
});

describe('the Feature Switch states of a test Edition', () => {
  it('turns every switch on but the ones it states', () => {
    const states = featureSwitchStates({ questionnaire: 'off' });

    expect(Object.keys(states)).toEqual(Object.keys(FEATURE_SWITCHES));
    expect(states.questionnaire).toBe('off');
    expect(Object.entries(states).filter(([, state]) => state !== 'on')).toEqual([
      ['questionnaire', 'off'],
    ]);
    expect(Object.values(featureSwitchStates()).every((state) => state === 'on')).toBe(true);
  });
});

describe('the Daily Goals', () => {
  it('takes options in rising order, each once, the highlighted among them', () => {
    expect(issuesOf(DailyGoalsSchema, { options: [10, 25, 50], highlighted: 25 })).toEqual([]);
    expect(issuesOf(DailyGoalsSchema, { options: [10], highlighted: 10 })).toEqual([]);
    expect(issuesOf(DailyGoalsSchema, { options: [10, 50, 25], highlighted: 10 })).toEqual([
      'options: Expected the Daily Goals in rising order, each once',
    ]);
    expect(issuesOf(DailyGoalsSchema, { options: [10, 10], highlighted: 10 })).toHaveLength(1);
    expect(issuesOf(DailyGoalsSchema, { options: [25, 10], highlighted: 10 })).toHaveLength(1);
    expect(issuesOf(DailyGoalsSchema, { options: [10, 25], highlighted: 50 })).toEqual([
      'highlighted: Expected the highlighted Daily Goal among the options',
    ]);
  });
});

describe('the onboarding Notification times', () => {
  it('takes the morning, midday and evening times in time order', () => {
    const times = { morning: '09:00', midday: '13:00', evening: '20:30' };

    expect(issuesOf(OnboardingNotificationTimesSchema, times)).toEqual([]);
    expect(issuesOf(OnboardingNotificationTimesSchema, { ...times, morning: '13:00' })).toEqual([
      ': Expected the morning, midday and evening times in time order',
    ]);
    expect(
      issuesOf(OnboardingNotificationTimesSchema, { ...times, evening: '13:00' }),
    ).toHaveLength(1);
    expect(issuesOf(OnboardingNotificationTimesSchema, { ...times, midday: '08:00' })).toHaveLength(
      1,
    );
    expect(issuesOf(OnboardingNotificationTimesSchema, { ...times, midday: '21:00' })).toHaveLength(
      1,
    );
  });
});

describe('the settings a new user starts with', () => {
  it('keeps the default notification times in time order', () => {
    const defaults = {
      ...config.userSettingDefaults,
      notificationTimes: ['19:00', '09:00'],
    };

    expect(UserSettingDefaultsConfigSchema.parse(defaults).notificationTimes).toEqual([
      '09:00',
      '19:00',
    ]);
  });
});

describe('the Feature Switches of the widget package', () => {
  it('lists each under the widgets, on the widget, and on in the Ukrainian Edition', () => {
    const switches = ['widgetButtons', 'widgetQuiz', 'widgetCategoryMode', 'widgetPin'] as const;

    for (const key of switches) {
      expect(FEATURE_SWITCHES[key]).toMatchObject({ group: 'widgets', dependsOn: ['widget'] });
      expect(config.featureSwitches[key]).toBe('on');
    }
  });
});
