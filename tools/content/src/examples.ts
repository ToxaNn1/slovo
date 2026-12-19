/**
 * ADR 0146 on a Word's Examples, as the gate of rewritten drafts reads them:
 * 2 or 3 Examples, at least one the Edition's own without `author`, none
 * with an editorial bracket or a «..»/«…» cut, and an authored one only by an
 * author in the public domain. Each problem is a flag the model step fixes.
 */
import { z } from 'zod';

/**
 * The death years of the authors the Word conveyor met, by the name an
 * Example's `author` ends with (initials left out). An author not here is
 * not taken as public domain: the Example is dropped or replaced.
 */
const DEATH_YEARS: Readonly<Record<string, number>> = {
  Франко: 1916,
  'Панас Мирний': 1920,
  'Нечуй-Левицький': 1918,
  Коцюбинський: 1913,
  Кропивницький: 1910,
  Котляревський: 1838,
  Васильченко: 1932,
  'Драй-Хмара': 1939,
  Лепкий: 1941,
  Довженко: 1956,
  Хвильовий: 1933,
  Мартович: 1916,
  Гребінка: 1848,
  Кочерга: 1952,
  Плужник: 1936,
  'Леся Українка': 1913,
  'Квітка-Основʼяненко': 1843,
  Костомаров: 1885,
  Куліш: 1897,
  'Марко Вовчок': 1907,
  Глібов: 1893,
  Ірчан: 1937,
  Маковей: 1925,
  Самійленко: 1925,
  'Дніпрова Чайка': 1927,
  Івченко: 1939,
  Стороженко: 1874,
  Кониський: 1900,
  'Остап Вишня': 1956,
  Хоткевич: 1938,
  'Грицько Григоренко': 1924,
  Кримський: 1942,
  Шевченко: 1861,
  // PluG authors (ADR 0196), by their whole name where the surname is shared.
  'Андрій Чайковський': 1935,
  'Адріан Кащенко': 1921,
  'Антін Крушельницький': 1937,
  'Дмитро Яворницький': 1940,
  'Дмитро Дорошенко': 1951,
  'Архип Тесленко': 1911,
  'Федір Заревич': 1879,
  'Володимир Винниченко': 1951,
  'Сергій Єфремов': 1939,
  'Михайло Грушевський': 1934,
  'Ольга Кобилянська': 1942,
  'Наталя Кобринська': 1920,
  'Юліан Опільський': 1937,
  'Степан Руданський': 1873,
  'Микола Голубець': 1942,
  'Юрій Яновський': 1954,
  'Всеволод Петрів': 1948,
};

/** The table for the model step's prompt: `Франко (1916), …`. */
export const PUBLIC_DOMAIN_NAMES = Object.entries(DEATH_YEARS)
  .map(([name, year]) => `${name} (${String(year)})`)
  .join(', ');

/** The author as the table names them: NFC, the Ukrainian apostrophe, no leading initials. */
function nameOf(author: string): string {
  return author
    .normalize('NFC')
    .replace(/['’]/gu, 'ʼ')
    .trim()
    .replace(/^(?:\p{Lu}\.\s*)+/u, '');
}

/** The author's death year by the table: their whole name, else its last word. */
export function deathYear(author: string): number | undefined {
  const name = nameOf(author);
  return DEATH_YEARS[name] ?? DEATH_YEARS[name.split(/\s+/u).at(-1) ?? ''];
}

/**
 * Whether an author's works are free in `year`: 70 full years have passed
 * since 1 January of the year after their death.
 */
export function isPublicDomain(author: string, year: number): boolean {
  const died = deathYear(author);
  return died !== undefined && year >= died + 71;
}

const Examples = z.array(z.object({ text: z.string(), author: z.string().optional() }));

/** The flags of a draft's `examples` in `year`; none when ADR 0146 is met. */
export function exampleFlags(examples: unknown, year: number): string[] {
  const parsed = Examples.safeParse(examples ?? []);
  const list = parsed.success ? parsed.data : [];
  const flags: string[] = [];
  if (list.length < 2 || list.length > 3) {
    flags.push(
      `examples: ${String(list.length)} Example(s); a Word has 2 or 3, at least one the Edition’s own without an author`,
    );
  } else if (list.every(({ author }) => author !== undefined)) {
    flags.push(
      'examples: every Example has an author; at least one must be the Edition’s own, without an author',
    );
  }
  for (const [index, { text, author }] of list.entries()) {
    const which = `examples: Example ${String(index)}`;
    if (/[[\]]/u.test(text)) flags.push(`${which} has an editorial bracket […]: «${text}»`);
    if (/\.\.|…/u.test(text)) flags.push(`${which} has a «..» or «…» cut: «${text}»`);
    if (author === undefined || isPublicDomain(author, year)) continue;
    const died = deathYear(author);
    flags.push(
      died === undefined
        ? `${which} is by ${author}, whom the public-domain table does not know: drop the Example (keptExamples) or write the Edition’s own`
        : `${which} is by ${author}, who died in ${String(died)} and is not in the public domain in ${String(year)}: drop the Example (keptExamples) or write the Edition’s own`,
    );
  }
  return flags;
}
