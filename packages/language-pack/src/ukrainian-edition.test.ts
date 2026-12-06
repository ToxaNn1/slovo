import { describe, expect, it } from 'vitest';

import { loadDecor } from '@slovo/core';

import { ukrainian as edition, ukrainianFolder } from './test-support';

describe('the UA Edition', () => {
  it('marks Stress, sorts with the Ukrainian alphabet, allows the apostrophe and hyphen in a Lemma and the comma and dash in an expression, reads three apostrophes as one and knows the reflexive endings', () => {
    const { partOfSpeechSigns, nounClasses, ...traits } = edition.languageTraits;

    expect(partOfSpeechSigns).toBeDefined();
    expect(nounClasses).toBeDefined();
    expect(traits).toEqual({
      stress: { marked: true, vowels: 'а е є и і ї о у ю я'.split(' ') },
      alphabet: 'а б в г ґ д е є ж з и і ї й к л м н о п р с т у ф х ц ч ш щ ь ю я'.split(' '),
      lemmaPunctuation: ['ʼ', "'", '-'],
      expressionPunctuation: [',', '—'],
      apostrophes: ['ʼ', "'", '’'],
      sortLocale: 'uk',
      // The Ukrainian layout on the keys of a Latin keyboard, so Search reads «j,hex» as «обруч».
      latinKeys: Object.fromEntries(
        Array.from("qwertyuiop[]asdfghjkl;'zxcvbnm,.`", (key, index) => [
          key,
          Array.from('йцукенгшщзхїфівапролджєячсмитьбюʼ')[index],
        ]),
      ),
      reflexiveEndings: ['ся', 'сь'],
      keyboard: ['й ц у к е н г ш щ з х', 'ф і в а п р о л д ж є', 'я ч с м и т ь б ю ї ґ'].map(
        (row) => row.split(' '),
      ),
    });
  });

  it('signs verbs and adjectives by their endings and lists the function words, so no Distractor stands out by its part of speech', () => {
    const signs = edition.languageTraits.partOfSpeechSigns;

    expect(signs?.verb?.endings).toEqual(expect.arrayContaining(['ти', 'тися']));
    expect(signs?.adjective?.endings).toContain('ий');
    expect(signs?.interjection?.words).toContain('ого');
    expect(signs?.conjunction?.words).toContain('бо');
    expect(signs?.preposition?.words).toContain('щодо');
    expect(signs?.adverb?.words).toEqual(expect.arrayContaining(['легко', 'трішки', 'гаразд']));
    expect(signs?.noun).toBeUndefined();
  });

  it('names the head of the words and phrases of the sim replay of 02.12, so no Distractor of another head gives the right option away', () => {
    const signs = edition.languageTraits.partOfSpeechSigns;

    expect(signs?.adverb?.words).toEqual(expect.arrayContaining(['раптом', 'загалом']));
    expect(signs?.adverb?.phrases).toEqual(expect.arrayContaining(['до речі', 'одне слово']));
    expect(signs?.preposition?.phrases).toContain('зважаючи на');
    expect(signs?.interjection?.words).toEqual(expect.arrayContaining(['вибач', 'вибачте']));
  });

  it('classes the nouns of Corrections by gender, number and animacy, so a Distractor fits the frame of «Дякую за відгук»', () => {
    const classes = edition.languageTraits.nounClasses;

    expect(classes?.['masculine']).toEqual(expect.arrayContaining(['відгук', 'знімок', 'цінник']));
    expect(classes?.['masculineAnimate']).toContain('кадровик');
    expect(classes?.['feminine']).toContain('сторона');
    expect(classes?.['masculine']).not.toContain('кадровик');
  });

  it('turns every Feature Switch on but the paused Seasonal Decor, calligraphy, Search button and the Games the owner hid on 15.11', () => {
    expect(edition.isFeatureEnabled('game')).toBe(true);
    expect(edition.isFeatureEnabled('corrections')).toBe(true);
    expect(edition.isFeatureEnabled('synonymRows')).toBe(true);
    expect(edition.isFeatureEnabled('tips')).toBe(true);
    expect(edition.isFeatureEnabled('account')).toBe(true);
    expect(edition.isFeatureEnabled('signInWithApple')).toBe(true);
    expect(edition.isFeatureEnabled('sync')).toBe(true);
    expect(edition.isFeatureEnabled('contentUpdates')).toBe(true);
    expect(edition.isFeatureEnabled('notifications')).toBe(true);
    expect(edition.isFeatureEnabled('widget')).toBe(true);
    expect(edition.isFeatureEnabled('shareCards')).toBe(true);
    expect(edition.isFeatureEnabled('pronunciation')).toBe(true);
    // Paused for the owner's test pass: the Feed's Search button.
    expect(edition.isFeatureEnabled('searchButton')).toBe(false);
    expect(edition.isFeatureEnabled('wordOfTheDay')).toBe(true);
    expect(edition.isFeatureEnabled('statistics')).toBe(true);
    expect(edition.isFeatureEnabled('knowledge')).toBe(true);
    // Off by the owner's decision: a Feed card shows everything at once.
    expect(edition.isFeatureEnabled('selfCheck')).toBe(false);
    expect(edition.isFeatureEnabled('feedTab')).toBe(true);
    expect(edition.isFeatureEnabled('rarityCeiling')).toBe(true);
    expect(edition.isFeatureEnabled('gameReview')).toBe(true);
    expect(edition.isFeatureEnabled('gameGuessWord')).toBe(true);
    expect(edition.isFeatureEnabled('gameCorrection')).toBe(true);
    expect(edition.isFeatureEnabled('gameStress')).toBe(true);
    // Hidden by the owner, 15.11: «Пари», «Анаграми», «Виживання», «Склади вислів», «Впиши слово», «За літерами», «Звідки слово» and the Daily Crossword.
    expect(edition.isFeatureEnabled('gamePairs')).toBe(false);
    expect(edition.isFeatureEnabled('gameSurvival')).toBe(false);
    expect(edition.isFeatureEnabled('gameTimed')).toBe(true);
    expect(edition.isFeatureEnabled('gameIdiomMeaning')).toBe(true);
    expect(edition.isFeatureEnabled('gameAnglicism')).toBe(true);
    expect(edition.isFeatureEnabled('gameBuildIdiom')).toBe(false);
    expect(edition.isFeatureEnabled('gameTypeWord')).toBe(false);
    expect(edition.isFeatureEnabled('gameAnagram')).toBe(false);
    expect(edition.isFeatureEnabled('gameByLetters')).toBe(false);
    expect(edition.isFeatureEnabled('gameOrigin')).toBe(false);
    expect(edition.isFeatureEnabled('dailyCrossword')).toBe(false);
    expect(edition.isFeatureEnabled('search')).toBe(true);
    expect(edition.isFeatureEnabled('rarityTest')).toBe(true);
    expect(edition.isFeatureEnabled('weeklyRecap')).toBe(true);
    expect(edition.isFeatureEnabled('yesterday')).toBe(true);
    expect(edition.isFeatureEnabled('wordOfTheDayArchive')).toBe(true);
    expect(edition.isFeatureEnabled('activeDaysCalendar')).toBe(true);
    expect(edition.isFeatureEnabled('dailyGoal')).toBe(true);
    expect(edition.isFeatureEnabled('politePause')).toBe(true);
    expect(edition.isFeatureEnabled('firstWeek')).toBe(true);
    expect(edition.isFeatureEnabled('seasonalDecor')).toBe(false);
    expect(edition.isFeatureEnabled('stressAnimation')).toBe(true);
    expect(edition.isFeatureEnabled('illustrations')).toBe(true);
    expect(edition.isFeatureEnabled('mistakeReports')).toBe(true);
    expect(edition.isFeatureEnabled('communityCounters')).toBe(true);
    expect(edition.isFeatureEnabled('communityWord')).toBe(true);
    expect(edition.isFeatureEnabled('calligraphy')).toBe(false);
    expect(edition.isFeatureEnabled('spotlight')).toBe(true);
    expect(edition.isFeatureEnabled('appIntents')).toBe(true);
    expect(edition.isFeatureEnabled('collectionLinks')).toBe(true);
    expect(edition.isFeatureEnabled('replaceOpenEntry')).toBe(true);
    expect(edition.isFeatureEnabled('analytics')).toBe(true);
  });

  it('reads Words in five Narrator Voices, Соломія by default', () => {
    expect(edition.narratorVoices.map(({ name }) => name)).toEqual([
      'Соломія',
      'Оксана',
      'Тарас',
      'Марта',
      'Остап',
    ]);
    expect(edition.narratorVoiceOf(undefined).name).toBe('Соломія');
  });

  it('starts new users on the agreed defaults', () => {
    expect(edition.userSettingDefaults).toEqual({
      theme: 'system',
      textSize: 'system',
      vibration: true,
      notificationTimes: ['09:00', '19:00'],
      mix: {
        categoryIds: 'all',
        correctionCategoryIds: 'all',
        kinds: { correction: true, idiom: true, synonymRow: true, tip: true },
      },
      rarityCeiling: 5,
      narratorVoice: 'solomiia',
    });
  });

  it('describes every Category in one line and holds «Розстріляна лексика» alone quiet, with the board text', () => {
    const { categories, correctionCategories } = ukrainianFolder.read('config');
    const all = [...categories, ...correctionCategories];

    expect(all).toHaveLength(23);
    expect(
      all.every(({ description }) => description.length > 0 && !description.includes('\n')),
    ).toBe(true);
    expect(all.filter(({ tone }) => tone === 'quiet')).toEqual([
      expect.objectContaining({
        id: 'repressed-words',
        description: 'Слова, які вилучали зі словників у 1930-х. Повертаємо їх тихо.',
      }),
    ]);
  });

  it('draws a pictogram and a cover for every Category and Correction Category, «Розстріляна лексика» quiet', () => {
    const art = loadDecor(ukrainianFolder.read('decor')).categories ?? {};
    const { categories, correctionCategories } = ukrainianFolder.read('config');
    const ids = [...categories, ...correctionCategories].map(({ id }) => id);

    expect(Object.keys(art).toSorted()).toEqual(ids.toSorted());
    expect(art['repressed-words']?.cover).toBe('quiet');
    expect(
      Object.entries(art)
        .filter(([, { cover }]) => cover === 'quiet')
        .map(([id]) => id),
    ).toEqual(['repressed-words']);
  });
});
