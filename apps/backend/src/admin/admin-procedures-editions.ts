import type { Edition } from '@slovo/server-core';

import { adminImplementer } from './admin-procedures-parts';

/** The Editions the backend serves, as the global Edition filter lists them, and an Edition's card. */
export function editionsProcedures({ served }: { readonly served: readonly Edition[] }) {
  const os = adminImplementer();
  return {
    editions: os.editions.handler(() => ({
      editions: served.map(({ config }) => ({ id: config.id, displayName: config.displayName })),
    })),

    editionCard: os.editionCard.handler(({ input, errors }) => {
      const edition = served.find(({ config }) => config.id === input.editionId);
      if (edition === undefined) throw errors.NOT_FOUND();
      const {
        id,
        displayName,
        locale,
        categories,
        correctionCategories,
        levels,
        questionnaire,
        onboardingNotificationTimes,
        badges,
        moods,
        narratorVoices,
        languageTraits: { stress },
      } = edition.config;
      return {
        id,
        displayName,
        locale,
        categories,
        correctionCategories,
        levels,
        questionnaire,
        onboardingNotificationTimes,
        badges: badges.map(({ id: badgeId, name }) => ({ id: badgeId, name })),
        moods: moods.map(({ id: moodId, name }) => ({ id: moodId, name })),
        narratorVoices: narratorVoices.voices.map(({ id: voiceId, name }) => ({
          id: voiceId,
          name,
        })),
        stressVowels: stress.marked ? [...stress.vowels] : [],
        gameModes: Object.entries(edition.strings.game.modes).map(([modeId, { title }]) => ({
          id: modeId,
          name: title,
        })),
      };
    }),
  };
}
