/**
 * The Region of a dialect Word, read from the sigla of its dictionary
 * articles: Грінченко names the county (`Пирят. у.`) or the regional
 * collection (`Шух.`) each Example comes from, and ЕСУМ closes a sense with
 * the dialect dictionary that has it (`Ж`, `Дз`). A siglum gives a place; a
 * place gives a Region only when that Region is one the Edition already
 * shows, so the reader never meets a new name the owner has not seen.
 */

/** Where a siglum points, and the Region it gives, if the place has one. */
interface Place {
  readonly place: string;
  readonly region?: string;
}

const WEST = 'Західна Україна';
const HUTSUL: Place = { place: 'Гуцульщина', region: 'Гуцульщина' };
const TRANSCARPATHIA: Place = { place: 'Закарпаття', region: 'Закарпаття' };
const CARPATHIANS: Place = { place: 'Карпати', region: 'Карпати' };
const BUKOVYNA: Place = { place: 'Буковина', region: 'Буковина і Покуття' };
const GALICIA: Place = { place: 'Галичина', region: 'Галичина' };
const POLTAVA: Place = { place: 'Полтавщина', region: 'Полтавщина' };
const DNIPRO: Place = { place: 'Наддніпрянщина', region: 'Наддніпрянщина' };
const SLOBODA: Place = { place: 'Слобожанщина', region: 'Слобожанщина' };
const PODILLIA: Place = { place: 'Поділля', region: 'Поділля' };
const WESTERN: Place = { place: WEST, region: WEST };

/** The Regions inside Західна Україна: several of them together name it. */
const WESTERN_REGIONS = new Set([
  WEST,
  'Гуцульщина',
  'Закарпаття',
  'Карпати',
  'Галичина',
  'Буковина і Покуття',
]);

/**
 * Грінченко's sigla of regional collections, without volume and page.
 */
const HRINCHENKO_COLLECTIONS: ReadonlyMap<string, Place> = new Map([
  ['Шух.', HUTSUL],
  ['Вх. Уг.', TRANSCARPATHIA],
  ['Вх. Лем.', CARPATHIANS],
  ['Вх. Зн.', WESTERN],
  ['Желех.', WESTERN],
  ['Гол.', WESTERN],
  ['Федьк.', BUKOVYNA],
  ['Галиц.', GALICIA],
]);

/**
 * Грінченко's counties (`Пирят. у.`) by the start of their name, as the OCR
 * may misread the rest («Лубев.» for «Лубен.»); a stem with a full stop must
 * match whole, so «Черк.» (Черкаси) stays apart from «Черниг.».
 */
const COUNTY_STEMS: readonly (readonly [Place, readonly string[]])[] = [
  [
    DNIPRO,
    [
      'Черк.',
      'Канев',
      'Чигир',
      'Звениг',
      'Уман',
      'Васильк',
      'Сквир',
      'Кіев',
      'Кієв',
      'Таращ',
      'Новомоск',
      'Екатер',
      'Павлогр',
      'Верхнедн',
      'Александр',
    ],
  ],
  [
    POLTAVA,
    [
      'Пирят',
      'Лохв',
      'Мирг',
      'Полт',
      'Конст',
      'Кобел',
      'Хорол',
      'Лубе',
      'Ромен',
      'Прилук',
      'Зіньк',
      'Гадяч',
      'Золотон',
      'Переяс',
      'Кременч',
    ],
  ],
  [
    SLOBODA,
    [
      'Харьк',
      'Змі',
      'Зме',
      'Валк',
      'Волч',
      'Ахт',
      'Богод',
      'Лебед',
      'Купян',
      'Изюм',
      'Староб',
      'Сумск',
    ],
  ],
  [
    PODILLIA,
    [
      'Брацл',
      'Винн',
      'Летич',
      'Литин',
      'Ольгоп',
      'Балт',
      'Гайсин',
      'Камен',
      'Ушиц',
      'Проскур',
      'Могил',
      'Ямп',
    ],
  ],
  [
    { place: 'Чернігівщина' },
    [
      'Чер',
      'Козел',
      'Нежин',
      'Конот',
      'Сосн',
      'Борз',
      'Остер',
      'Глух',
      'Кролев',
      'Новозыбк',
      'Городн',
    ],
  ],
  [{ place: 'Волинь' }, ['Волын', 'Житом', 'Ровен', 'Луцк', 'Ковел', 'Новоград', 'Владим']],
  [{ place: 'Полісся' }, ['Радом']],
  [{ place: 'Херсонщина' }, ['Херс', 'Елисав', 'Ананьев', 'Одес']],
  [{ place: 'Бессарабія' }, ['Хотин']],
];

function hrinchenkoPlace(siglum: string): Place | undefined {
  const collection = HRINCHENKO_COLLECTIONS.get(siglum);
  if (collection !== undefined) return collection;
  const county = /^(\p{L}+\.) у\.$/u.exec(siglum)?.[1];
  if (county === undefined) return undefined;
  return COUNTY_STEMS.find(([, stems]) =>
    stems.some((stem) => (stem.endsWith('.') ? county === stem : county.startsWith(stem))),
  )?.[0];
}

/** ЕСУМ's sigla of regional dialect dictionaries; general dictionaries give no place. */
const ESUM_PLACES: ReadonlyMap<string, Place> = new Map([
  ['Шух', HUTSUL],
  ['Дз', TRANSCARPATHIA],
  ['ВеУг', TRANSCARPATHIA],
  ['О', CARPATHIANS],
  ['ВеЛ', CARPATHIANS],
  ['Ж', WESTERN],
  ['ВеЗн', WESTERN],
  ['Ва', POLTAVA],
  ['Чаб', DNIPRO],
  ['Мо', { place: 'Одещина' }],
  ['Лис', { place: 'Полісся' }],
  ['ЛексПол', { place: 'Полісся' }],
  ['Корз', { place: 'Волинь' }],
]);

/** The sigla that close the senses of an ЕСУМ gloss: «намет Ж», «пастухів Г, СУМ, Ж». */
export function esumSigla(gloss: string): string[] {
  return gloss.split(';').flatMap((sense) => {
    const tail =
      /(?:^|\s)((?:[А-ЯІЇЄҐ][\p{Script=Cyrillic}]*)(?:,\s*[А-ЯІЇЄҐ][\p{Script=Cyrillic}]*)*)\s*$/u.exec(
        sense.trim(),
      )?.[1];
    return tail === undefined ? [] : tail.split(/,\s*/);
  });
}

/**
 * The index splits Верхратський's sigla in two («Вх.», «Лем. 395.»), as its
 * second word is not in capitals; they are one siglum again.
 */
function joinedVerkhratsky(sigla: readonly string[]): string[] {
  const joined: string[] = [];
  for (const [index, siglum] of sigla.entries()) {
    if (sigla[index - 1] === 'Вх.') continue;
    const next = sigla[index + 1];
    joined.push(siglum === 'Вх.' && next !== undefined ? `Вх. ${next}` : siglum);
  }
  return joined;
}

/** A siglum without its volume and page: «Шух. I. 76.» → «Шух.». */
function bare(siglum: string): string {
  return siglum.replace(/(?:\s+(?:[IVXІ]+|[А-ЯІЇЄҐ]|\d+)\.)+$/u, '');
}

export interface SiglumPlace {
  readonly siglum: string;
  readonly source: 'Грінченко' | 'ЕСУМ';
  readonly place: string;
}

export type RegionFinding =
  /** One live Region, or several western ones, named Західна Україна. */
  | { readonly kind: 'found'; readonly region: string; readonly places: readonly SiglumPlace[] }
  /** Live Regions far apart: a human picks one or drops the Word. */
  | { readonly kind: 'unclear'; readonly places: readonly SiglumPlace[] }
  /** No live Region; `places` names those with none. */
  | { readonly kind: 'none'; readonly places: readonly SiglumPlace[] };

/** The Region the sigla of a Word's Грінченко and ЕСУМ articles give. */
export function regionOfSigla(sigla: {
  readonly hrinchenko: readonly string[];
  readonly esum: readonly string[];
}): RegionFinding {
  const found: (SiglumPlace & { region?: string })[] = [];
  const add = (siglum: string, source: SiglumPlace['source'], place: Place | undefined) => {
    if (place === undefined || found.some((known) => known.siglum === siglum)) return;
    found.push({ siglum, source, ...place });
  };
  for (const siglum of joinedVerkhratsky(sigla.hrinchenko))
    add(siglum, 'Грінченко', hrinchenkoPlace(bare(siglum)));
  for (const siglum of sigla.esum) add(siglum, 'ЕСУМ', ESUM_PLACES.get(siglum));
  const places = found.map(({ siglum, source, place }) => ({ siglum, source, place }));
  const regions = [
    ...new Set(found.flatMap(({ region }) => (region === undefined ? [] : [region]))),
  ];
  const [only] = regions;
  if (only === undefined) return { kind: 'none', places };
  if (regions.length === 1) return { kind: 'found', region: only, places: livePlaces(found) };
  if (regions.every((region) => WESTERN_REGIONS.has(region)))
    return { kind: 'found', region: WEST, places: livePlaces(found) };
  return { kind: 'unclear', places: livePlaces(found) };
}

function livePlaces(found: readonly (SiglumPlace & { region?: string })[]): SiglumPlace[] {
  return found
    .filter(({ region }) => region !== undefined)
    .map(({ siglum, source, place }) => ({ siglum, source, place }));
}
