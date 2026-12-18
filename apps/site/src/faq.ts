import { GOAL } from './goal';
import { countOf } from './word-index';

/** A question of the landing's FAQ; `mail` is an address the answer links to. */
export interface FaqItem {
  q: string;
  a: string;
  mail?: string;
}

/** The forms of «рідкісне слово» for countOf. */
const RARE = ['рідкісне слово', 'рідкісні слова', 'рідкісних слів'] as const;

/**
 * The landing's questions, each answer a whole sentence that names SLOVO, so it
 * reads right when a search engine quotes it alone. `wordCount` is the live
 * Words the site is built from; a count never breaks across lines. SLOVO is free and stays free (owner, 03.12), so
 * no answer names a price or a paid feature.
 */
export function faqItems(wordCount: number): FaqItem[] {
  return [
    {
      q: 'Що таке SLOVO?',
      a: 'SLOVO — це безкоштовний застосунок для iPhone, у якому щодня зʼявляються рідкісні українські слова з тлумаченням, наголосом і прикладом. Їх можна гортати в стрічці, вчити в іграх і зберігати в колекції.',
    },
    {
      q: 'Звідки слова?',
      a: 'Слова в SLOVO — з академічних словників української мови. Кожне має тлумачення, наголос і приклад вживання.',
    },
    {
      q: 'Скільки слів у застосунку?',
      a: `Зараз у SLOVO ${countOf(wordCount, RARE)}, і їх стає більше. Мета — ${GOAL.toLocaleString('uk')}.`,
    },
    {
      q: 'Які слова вважаються рідкісними?',
      a: 'Рідкісні слова — ті, що нечасто трапляються в сучасних текстах: застарілі, діалектні, книжні або просто забуті. SLOVO позначає рідкість кожного слова від 1 до 5 за тим, як часто воно звучить у сучасній українській.',
    },
    {
      q: 'Чи працює без інтернету?',
      a: 'Так, SLOVO працює без інтернету: стрічка, ігри й колекції доступні офлайн.',
    },
    { q: 'Це безкоштовно?', a: 'Так, SLOVO безкоштовний і лишиться таким.' },
    {
      q: 'Навіщо акаунт?',
      a: 'Акаунт зберігає твої колекції, повторення й прогрес у SLOVO, щоб вони не губилися при зміні телефона.',
    },
    {
      q: 'Які дані ви збираєте?',
      a: 'Для акаунта SLOVO бере пошту, а синхронізація зберігає твої слова й прогрес. Анонімну статистику використання (PostHog) можна вимкнути в налаштуваннях, звіти про збої (Sentry) не містять особистих даних, оновлення застосунку надходять через Expo, а відвідування цього сайту рахує Cloudflare Web Analytics. Докладно — у Політиці приватності.',
    },
    { q: 'Є на Android?', a: 'Поки що SLOVO є лише для iPhone, версії для Android немає.' },
    {
      q: 'Для кого це?',
      a: 'SLOVO — для тих, кому звичайних слів замало: хто любить мову, читає і грає у словесні ігри.',
    },
    {
      q: 'Я знайшов помилку в слові.',
      a: 'Дякуємо! Напиши нам на пошту — виправимо помилку в SLOVO.',
      mail: 'support@slovoapp.org',
    },
  ];
}

/** The FAQ as schema.org's FAQPage: the same questions and answers the page shows. */
export function faqPage(items: readonly FaqItem[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.mail === undefined ? item.a : `${item.a} ${item.mail}`,
      },
    })),
  };
}
