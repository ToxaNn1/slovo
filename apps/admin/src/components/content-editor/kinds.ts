import {
  type Aspect,
  type ContentRecordOf,
  type CorrectionType,
  type Gender,
  type IdiomType,
  type PartOfSpeech,
  type Rarity,
  type Register,
  SHORT_DEFINITION_MAX_LENGTH,
} from '@slovo/contracts';
import type { AdminApiInputs } from '@slovo/contracts/admin-api';

/** A kind of record the content editor writes. */
export type ContentKind = AdminApiInputs['content']['record']['kind'];

/** A value a choice offers, with the label the owner reads. */
export interface Option {
  readonly value: string;
  readonly label: string;
}

/**
 * How a field is edited, one control per shape of value: a line or block of
 * text, a whole number, one value of a set, several values of a set, the
 * stressed vowels of a text field beside it, a rarity, one row per item of a
 * list, or labelled sub-fields of an object. An empty field is left out of
 * the record.
 */
export type FieldControl =
  | { readonly type: 'text' }
  /** A Curated Collection's publish date: empty means «одразу», fixed once the collection appeared. */
  | { readonly type: 'publish-date' }
  /** A block of text; with a limit, its character count shows against it. */
  | { readonly type: 'long-text'; readonly limit?: number }
  | { readonly type: 'number' }
  /** A yes or no, a tick that the record carries only when it is on. */
  | { readonly type: 'toggle' }
  | { readonly type: 'choice'; readonly options: readonly Option[] }
  | { readonly type: 'category'; readonly of: 'categories' | 'correctionCategories' }
  /** A Subcategory of the Category the field `of` holds, cleared when that Category changes (ADR 0239). */
  | { readonly type: 'subcategory'; readonly of: string }
  /**
   * A Curated Collection's pictogram: a Category or Correction Category whose
   * pictogram its tile draws; empty means the Edition's default.
   */
  | { readonly type: 'pictogram' }
  | { readonly type: 'chips'; readonly options: readonly Option[] }
  | { readonly type: 'stress'; readonly of: string }
  /** A rarity from 1 to 5, each button with what it means for the kind (ADR 0217). */
  | { readonly type: 'rarity'; readonly lines: Readonly<Record<Rarity, string>> }
  | { readonly type: 'list'; readonly item: FieldControl }
  /** A Curated Collection's Entries, picked from the records of the five kinds, in their order. */
  | { readonly type: 'entries' }
  | { readonly type: 'object'; readonly fields: readonly EditorField[] };

/** A field the editor edits, by its name in the record: with `N`, only a field its contract declares. */
export interface EditorField<N extends string = string> {
  readonly name: N;
  readonly label: string;
  readonly control: FieldControl;
}

/** The names of the fields the contracts declare for a kind's record. */
type FieldNameOf<K extends ContentKind> = Extract<keyof ContentRecordOf[K], string>;

/** The editor of one kind: every field it names is one the kind's contract declares. */
export interface KindEditorOf<K extends ContentKind> {
  readonly kind: K;
  readonly name: string;
  readonly fields: readonly EditorField<FieldNameOf<K>>[];
}

/** The editor of any kind. */
export type KindEditor = { readonly [K in ContentKind]: KindEditorOf<K> }[ContentKind];

const field = <N extends string>(
  name: N,
  label: string,
  control: FieldControl,
): EditorField<N> => ({
  name,
  label,
  control,
});

const TEXT: FieldControl = { type: 'text' };
const LONG_TEXT: FieldControl = { type: 'long-text' };
const NUMBER: FieldControl = { type: 'number' };
const TEXTS: FieldControl = { type: 'list', item: TEXT };
/** A Word's or an Idiom's Distractor pool: ids of other Entries of its kind (ADR 0232). */
const DISTRACTOR_POOL = field('distractorIds', 'Пул хибних варіантів (3–10 id)', TEXTS);
/** Whether a Word or an Idiom is kept out of every game and quiz (ADR 0232). */
const OUT_OF_GAME = field('outOfGame', 'Не брати в ігри: не питати й не давати хибним варіантом', {
  type: 'toggle',
});
/** The Categories of the Edition a Category field picks from, and the Subcategories of each by its id. */
export type CategoryOptions = Readonly<
  Record<'categories' | 'correctionCategories', readonly Option[]>
> & { readonly subcategories: ReadonlyMap<string, readonly Option[]> };

type Named = readonly { readonly id: string; readonly displayName: string }[];
type NamedWithParts = readonly (Named[number] & { readonly subcategories?: Named | undefined })[];

/**
 * An Edition's Categories and their Subcategories as options, each by the display name the app shows
 * for it; none while the Edition card is loading.
 */
export function categoryOptionsOf(
  card: { readonly categories: NamedWithParts; readonly correctionCategories: Named } | undefined,
): CategoryOptions {
  const of = (list: Named = []) =>
    list.map(({ id, displayName }) => ({ value: id, label: displayName }));
  return {
    categories: of(card?.categories),
    correctionCategories: of(card?.correctionCategories),
    subcategories: new Map(
      (card?.categories ?? []).map(({ id, subcategories }) => [id, of(subcategories)]),
    ),
  };
}

/** The Subcategories of the Category `categoryId`; none for a Category without them or for no Category. */
export const subcategoryOptionsOf = (
  { subcategories }: CategoryOptions,
  categoryId: unknown,
): readonly Option[] =>
  (typeof categoryId === 'string' ? subcategories.get(categoryId) : undefined) ?? [];

const optionsOf = (labels: Readonly<Record<string, string>>): readonly Option[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const choice = (labels: Readonly<Record<string, string>>): FieldControl => ({
  type: 'choice',
  options: optionsOf(labels),
});
const object = (...fields: EditorField[]): FieldControl => ({ type: 'object', fields });
const rows = (...fields: EditorField[]): FieldControl => ({
  type: 'list',
  item: object(...fields),
});

const PART_OF_SPEECH: Readonly<Record<PartOfSpeech, string>> = {
  noun: 'іменник',
  verb: 'дієслово',
  adjective: 'прикметник',
  adverb: 'прислівник',
  pronoun: 'займенник',
  numeral: 'числівник',
  preposition: 'прийменник',
  conjunction: 'сполучник',
  particle: 'частка',
  interjection: 'вигук',
};
const GENDER: Readonly<Record<Gender, string>> = {
  masculine: 'чоловічий',
  feminine: 'жіночий',
  neuter: 'середній',
  common: 'спільний',
  'plural-only': 'лише множина',
};
const ASPECT: Readonly<Record<Aspect, string>> = {
  perfective: 'доконаний',
  imperfective: 'недоконаний',
  both: 'двовидове',
};
const REGISTER: Readonly<Record<Register, string>> = {
  archaic: 'застаріле',
  dialectal: 'діалектне',
  bookish: 'книжне',
  colloquial: 'розмовне',
};
const IDIOM_TYPE: Readonly<Record<IdiomType, string>> = {
  idiom: 'фразеологізм',
  placeName: 'назва місця',
  proverb: 'приказка',
};
const CORRECTION_TYPE: Readonly<Record<CorrectionType, string>> = {
  surzhyk: 'суржик',
  wrongStress: 'неправильний наголос',
  calque: 'калька',
  officialese: 'канцелярит',
  paronym: 'пароніми',
  russianism: 'русизм',
  anglicism: 'англіцизм',
};

/** What each rarity of a Word means to a reader, from 1 to 5. */
const RARITY_LINES: Readonly<Record<Rarity, string>> = {
  1: 'чув, але не вживаю',
  2: 'знаю, але чую рідко',
  3: 'знає не кожен',
  4: 'знають одиниці',
  5: 'майже ніхто не знає',
};

/** The rarity of a Correction: how sneaky the mistake is (ADR 0217). */
const CORRECTION_RARITY_LINES: Readonly<Record<Rarity, string>> = {
  1: 'усі знають, що це помилка',
  2: 'помилку чути часто',
  3: 'помиляється не кожен',
  4: 'помиляються й освічені',
  5: 'освічені помиляються, не підозрюючи',
};

/** The rarity of an Idiom: how well known the expression is (ADR 0217). */
const IDIOM_RARITY_LINES: Readonly<Record<Rarity, string>> = {
  1: 'усі знають',
  2: 'знаю, але чую рідко',
  3: 'знає не кожен',
  4: 'знають одиниці',
  5: 'майже ніхто не знає',
};

/** The rarity of a Synonym Row: how rare its members are (ADR 0217). */
const SYNONYM_ROW_RARITY_LINES: Readonly<Record<Rarity, string>> = {
  1: 'усі члени звичні',
  2: 'кілька рідших',
  3: 'половина рідкісні',
  4: 'більшість рідкісні',
  5: 'майже всі рідкісні',
};

/** The rarity of a Tip: how hard the rule is (ADR 0217). */
const TIP_RARITY_LINES: Readonly<Record<Rarity, string>> = {
  1: 'просте, усі знають',
  2: 'відоме правило',
  3: 'треба памʼятати',
  4: 'складне правило',
  5: 'тонкість для знавців',
};

/** The rarity field of a kind, with what each rarity means for it. */
const rarityField = (lines: Readonly<Record<Rarity, string>>) =>
  field('rarity', 'Рідкісність', { type: 'rarity', lines });

const TEXT_AND_AUTHOR = [field('text', 'Текст', LONG_TEXT), field('author', 'Автор', TEXT)];
const SOURCE = rows(
  field('title', 'Назва', TEXT),
  field('shortName', 'Скорочення', TEXT),
  field('url', 'Посилання', TEXT),
  field('archivedUrl', 'Посилання на архів', TEXT),
);
const ROW_WORD = [
  field('text', 'Слово', TEXT),
  field('stress', 'Наголос', { type: 'stress', of: 'text' }),
  field('wordId', 'Слово в словнику', TEXT),
];

const PRIMARY_DEFINITION = field('primaryDefinition', 'Основне тлумачення', LONG_TEXT);
const SHORT_DEFINITION = field('shortDefinition', 'Коротке тлумачення', {
  type: 'long-text',
  limit: SHORT_DEFINITION_MAX_LENGTH,
});
const EXTRA_DEFINITIONS = field('extraDefinitions', 'Додаткові тлумачення', TEXTS);
const EXAMPLES = field('examples', 'Приклади', rows(...TEXT_AND_AUTHOR));
const EXAMPLE = field('example', 'Приклад', object(...TEXT_AND_AUTHOR));
const ETYMOLOGY = field('etymology', 'Етимологія', LONG_TEXT);
const SOURCES = field('sources', 'Джерела', SOURCE);
const NON_STANDARD_FORM = field('nonStandardForm', 'Ненормативна форма', TEXT);
const EXPLANATION = field('explanation', 'Пояснення', LONG_TEXT);

/**
 * The editor of every kind, with the fields the contracts define for it
 * (Word, Idiom, Correction, Tip, Synonym Row, Curated Collection and Crossword day
 * schemas).
 * Categories, translation, topic and CEFR fields are not edited here.
 */
export const CONTENT_KINDS: readonly KindEditor[] = [
  {
    kind: 'word',
    name: 'Слова',
    fields: [
      field('lemma', 'Лема', TEXT),
      field('stress', 'Наголос', { type: 'stress', of: 'lemma' }),
      field('partOfSpeech', 'Частина мови', choice(PART_OF_SPEECH)),
      field('gender', 'Рід', choice(GENDER)),
      field('aspect', 'Вид дієслова', choice(ASPECT)),
      PRIMARY_DEFINITION,
      SHORT_DEFINITION,
      EXTRA_DEFINITIONS,
      EXAMPLES,
      field('synonyms', 'Синоніми', TEXTS),
      field('antonyms', 'Антоніми', TEXTS),
      ETYMOLOGY,
      field('registers', 'Регістри', { type: 'chips', options: optionsOf(REGISTER) }),
      field('region', 'Регіон', TEXT),
      field('history', 'Історія', LONG_TEXT),
      field('origin', 'Походження', TEXT),
      field('illustration', 'Ілюстрація', TEXT),
      field('categoryId', 'Категорія', { type: 'category', of: 'categories' }),
      field('subcategoryId', 'Підкатегорія', { type: 'subcategory', of: 'categoryId' }),
      rarityField(RARITY_LINES),
      SOURCES,
      field('correctionIds', 'Виправлення', TEXTS),
      DISTRACTOR_POOL,
      OUT_OF_GAME,
    ],
  },
  {
    kind: 'idiom',
    name: 'Ідіоми',
    fields: [
      field('expression', 'Вираз', TEXT),
      field('idiomType', 'Тип ідіоми', choice(IDIOM_TYPE)),
      PRIMARY_DEFINITION,
      EXTRA_DEFINITIONS,
      EXAMPLES,
      ETYMOLOGY,
      rarityField(IDIOM_RARITY_LINES),
      SOURCES,
      DISTRACTOR_POOL,
      OUT_OF_GAME,
    ],
  },
  {
    kind: 'correction',
    name: 'Виправлення',
    fields: [
      NON_STANDARD_FORM,
      field('correctionType', 'Тип виправлення', choice(CORRECTION_TYPE)),
      field('standardEquivalents', 'Нормативні відповідники', TEXTS),
      EXPLANATION,
      field(
        'examplePair',
        'Пара прикладів',
        object(
          field('nonStandard', 'Ненормативний приклад', TEXT),
          field('standard', 'Нормативний приклад', TEXT),
        ),
      ),
      field('distractors', 'Хибні варіанти («Обери правильне»)', TEXTS),
      field('categoryId', 'Категорія', { type: 'category', of: 'correctionCategories' }),
      rarityField(CORRECTION_RARITY_LINES),
      SOURCES,
      field(
        'literaryUses',
        'Літературні вжитки',
        rows(
          field('text', 'Цитата', LONG_TEXT),
          field('author', 'Автор', TEXT),
          field('work', 'Твір', TEXT),
          field('authorDeathYear', 'Рік смерті автора', NUMBER),
          field('workYear', 'Рік твору', NUMBER),
          field('url', 'Посилання', TEXT),
        ),
      ),
    ],
  },
  {
    kind: 'tip',
    name: 'Поради',
    fields: [
      field('title', 'Заголовок', TEXT),
      NON_STANDARD_FORM,
      field('standardForm', 'Нормативна форма', TEXT),
      EXPLANATION,
      EXAMPLE,
      rarityField(TIP_RARITY_LINES),
      SOURCES,
      field(
        'gameQuestion',
        'Питання гри',
        object(
          field('prompt', 'Питання', TEXT),
          field('rightAnswer', 'Правильна відповідь', TEXT),
          field('wrongAnswers', 'Неправильні відповіді', TEXTS),
        ),
      ),
    ],
  },
  {
    kind: 'synonymRow',
    name: 'Синонімічні ряди',
    fields: [
      field('dominant', 'Домінанта', object(...ROW_WORD)),
      field('meaning', 'Значення', LONG_TEXT),
      field(
        'members',
        'Члени ряду',
        rows(...ROW_WORD, field('shadeNote', 'Відтінок значення', TEXT)),
      ),
      EXAMPLE,
      rarityField(SYNONYM_ROW_RARITY_LINES),
      SOURCES,
    ],
  },
  {
    kind: 'curatedCollection',
    name: 'Добірки',
    fields: [
      field('name', 'Назва', TEXT),
      field('description', 'Опис', LONG_TEXT),
      field('publishedOn', 'Дата публікації', { type: 'publish-date' }),
      field('entryIds', 'Записи добірки', { type: 'entries' }),
      field('pictogram', 'Піктограма', { type: 'pictogram' }),
    ],
  },
  {
    kind: 'crosswordDay',
    name: 'Кросворди дня',
    fields: [
      field('date', 'Дата', TEXT),
      field(
        'words',
        'Слова кросворду',
        rows(
          field('entryId', 'Запис', TEXT),
          field('answer', 'Відповідь', TEXT),
          field('clue', 'Підказка', TEXT),
          field('row', 'Рядок', NUMBER),
          field('column', 'Стовпець', NUMBER),
          field(
            'direction',
            'Напрямок',
            choice({ across: 'по горизонталі', down: 'по вертикалі' }),
          ),
        ),
      ),
    ],
  },
];

/** The editor of a kind, none for a kind the editor does not write. */
export const kindEditorOf = (kind: string): KindEditor | undefined =>
  CONTENT_KINDS.find((editor) => editor.kind === kind);

/** The name the owner reads for a kind: the kind itself for one the editor does not write. */
export const kindNameOf = (kind: string): string => kindEditorOf(kind)?.name ?? kind;

/** The fields of a kind's editor, none for a kind the editor does not write. */
export const kindFieldsOf = (kind: string): readonly EditorField[] =>
  kindEditorOf(kind)?.fields ?? [];

/** What a control holds while the owner edits it: texts as typed, lists and sub-fields as they are. */
export type FormValue =
  | string
  | number
  | boolean
  | undefined
  | readonly FormValue[]
  | { readonly [name: string]: FormValue };

/** The sub-fields of an object a control holds. */
export type FormObject = Readonly<Record<string, FormValue>>;

export const isList = (value: FormValue): value is readonly FormValue[] => Array.isArray(value);

export const isObject = (value: FormValue): value is FormObject =>
  typeof value === 'object' && !Array.isArray(value);

/** Whether a letter is one of the Edition's vowels, the letters a Stress can fall on. */
export const isVowel = (vowels: readonly string[], letter: string) =>
  vowels.includes(letter.toLowerCase());

/**
 * The fields' values with one field set to `value`: a Stress of that field's
 * text keeps only the positions that still fall on a vowel of the new text,
 * since a position the text no longer has cannot be drawn or removed; a
 * Subcategory of that field's Category is cleared once the Category changes.
 */
export function withFieldValue(
  fields: readonly EditorField[],
  values: FormObject,
  name: string,
  value: FormValue,
  vowels: readonly string[],
): FormObject {
  const letters = Array.from(typeof value === 'string' ? value : '');
  const cleared = Object.fromEntries(
    fields
      .filter(
        ({ control }) =>
          control.type === 'subcategory' && control.of === name && values[name] !== value,
      )
      .map((subcategory) => [subcategory.name, '']),
  );
  const stresses = fields.filter(({ control }) => control.type === 'stress' && control.of === name);
  return stresses.reduce<FormObject>(
    (next, stress) => {
      const positions = next[stress.name];
      if (!isList(positions)) return next;
      const kept = positions.filter(
        (position) => typeof position === 'number' && isVowel(vowels, letters[position] ?? ''),
      );
      return { ...next, [stress.name]: kept };
    },
    { ...values, ...cleared, [name]: value },
  );
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The value a field's control holds for a record's value (undefined: a new, empty one). */
export function formValueOf(control: FieldControl, value: unknown): FormValue {
  switch (control.type) {
    case 'number':
      return typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
    case 'rarity':
      return typeof value === 'number' ? value : undefined;
    case 'toggle':
      return value === true;
    case 'chips':
    case 'entries':
      return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    case 'stress':
      return Array.isArray(value) ? value.filter((item) => typeof item === 'number') : [];
    case 'list':
      return Array.isArray(value) ? value.map((item) => formValueOf(control.item, item)) : [];
    case 'object':
      return Object.fromEntries(
        control.fields.map(({ name, control: sub }) => [
          name,
          formValueOf(sub, isRecord(value) ? value[name] : undefined),
        ]),
      );
    default:
      return typeof value === 'string' ? value : '';
  }
}

/** A field's value read back from its control, or why it can't be read. */
export type Read =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly message: string };

const EMPTY: Read = { ok: true, value: undefined };

/** The record's value of a field from what its control holds; an empty field reads as undefined. */
export function recordValueOf(control: FieldControl, value: FormValue): Read {
  switch (control.type) {
    case 'number': {
      if (typeof value !== 'string' || value.trim() === '') return EMPTY;
      const number = Number(value);
      return Number.isFinite(number)
        ? { ok: true, value: number }
        : { ok: false, message: 'Тут має бути число' };
    }
    case 'rarity':
      return { ok: true, value: typeof value === 'number' ? value : undefined };
    case 'toggle':
      return value === true ? { ok: true, value: true } : EMPTY;
    case 'chips':
    case 'stress':
    case 'entries':
      return isList(value) && value.length > 0 ? { ok: true, value } : EMPTY;
    case 'list': {
      if (!isList(value)) return EMPTY;
      const items: unknown[] = [];
      for (const item of value) {
        const read = recordValueOf(control.item, item);
        if (!read.ok) return read;
        if (read.value !== undefined) items.push(read.value);
      }
      return items.length === 0 ? EMPTY : { ok: true, value: items };
    }
    case 'object': {
      if (!isObject(value)) return EMPTY;
      const fields: Record<string, unknown> = {};
      for (const { name, control: sub } of control.fields) {
        const read = recordValueOf(sub, value[name]);
        if (!read.ok) return read;
        if (read.value !== undefined) fields[name] = read.value;
      }
      return Object.keys(fields).length === 0 ? EMPTY : { ok: true, value: fields };
    }
    default:
      return typeof value === 'string' && value.trim() !== '' ? { ok: true, value } : EMPTY;
  }
}

const labelOf = (options: readonly Option[], value: FormValue) =>
  options.find((option) => option.value === value)?.label ??
  (typeof value === 'string' ? value : '');

/** A control's value as one line of text, as the stale diff shows it. */
export function shownOf(control: FieldControl, value: FormValue): string {
  switch (control.type) {
    case 'choice':
      return value === '' ? '' : labelOf(control.options, value);
    case 'chips':
      return isList(value) ? value.map((item) => labelOf(control.options, item)).join(', ') : '';
    case 'stress':
      return isList(value)
        ? value
            .map((position) => (typeof position === 'number' ? String(position + 1) : ''))
            .join(', ')
        : '';
    case 'rarity':
      return typeof value === 'number' ? String(value) : '';
    case 'toggle':
      return value === true ? 'так' : '';
    case 'entries':
      return isList(value) ? value.filter((id) => typeof id === 'string').join('; ') : '';
    case 'list':
      return isList(value)
        ? value
            .map((item) => shownOf(control.item, item))
            .filter((text) => text !== '')
            .join('; ')
        : '';
    case 'object':
      return isObject(value)
        ? control.fields
            .map(({ name, control: sub }) => shownOf(sub, value[name]))
            .filter((text) => text !== '')
            .join(' · ')
        : '';
    default:
      return typeof value === 'string' ? value : '';
  }
}
