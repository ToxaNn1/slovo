import { ownValue } from '@slovo/contracts';
import type { AdminApiOutputs } from '@slovo/contracts/admin-api';

type EditionCard = AdminApiOutputs['editionCard'];

/**
 * The Ukrainian names «Онбординг і налаштування» gives the onboarding steps,
 * the settings and their values, as the app names them. A key none names has
 * no name here: the card shows the key itself, muted.
 */

/** Each onboarding step by its kind, after the step's question or purpose in the app. */
const STEPS: Readonly<Record<string, string>> = {
  welcome: 'Вітання',
  statisticsConsent: 'Статистика',
  firstWord: 'Перше слово',
  voiceStep: 'Голос',
  playStep: 'Ігри',
  level: 'Рівень',
  rarityTest: 'Тест рідкісності',
  why: 'Навіщо',
  source: 'Звідки',
  dailyGoal: 'Ціль дня',
  notificationTime: 'Нагадування',
};

/** Each setting the card shows, by its key, as the app's Settings names it. */
const SETTINGS: Readonly<Record<string, string>> = {
  theme: 'Тема',
  textSize: 'Шрифт і розмір',
  narratorVoice: 'Голос диктора',
  noCounters: 'Без лічильників',
  selfCheck: 'Перевір себе',
  vibration: 'Вібрація',
  sounds: 'Звуки',
};

const ON_OFF: Readonly<Record<string, string>> = { true: 'Увімкнено', false: 'Вимкнено' };

/** The values of each setting other than the Narrator Voice, whose names come from the Editions. */
const VALUES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  theme: { system: 'Системна', light: 'Світла', dark: 'Темна' },
  textSize: { system: 'Як у системі', larger: 'Більший', largest: 'Найбільший' },
  noCounters: ON_OFF,
  selfCheck: ON_OFF,
  vibration: ON_OFF,
  sounds: ON_OFF,
};

export const stepName = (step: string): string | undefined => ownValue(STEPS, step);

export const settingName = (setting: string): string | undefined => ownValue(SETTINGS, setting);

/** A setting's value by its name in the app; a Narrator Voice by its name in the Editions read. */
export function settingValueName(
  setting: string,
  value: string,
  cards: readonly EditionCard[],
): string | undefined {
  if (setting === 'narratorVoice')
    return cards.flatMap(({ narratorVoices }) => narratorVoices).find(({ id }) => id === value)
      ?.name;
  const values = ownValue(VALUES, setting);
  return values && ownValue(values, value);
}
