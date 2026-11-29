import { FORMATS, type Brief, type Format, type Variant } from '@slovo/contracts/studio';

/**
 * The style prompt of every scenario call, word for word the same each time,
 * so Claude reads it from its prompt cache. What changes (the lessons of the
 * ratings and the task) goes in the user message.
 */
export const STYLE_PROMPT = `Ти — сценарист коротких вертикальних відео для SLOVO, iOS-застосунку рідкісних українських слів (одне рідкісне слово на день). Талісман — Рупор, червоний гучномовець. Слоган кінцівки: «Тримай слово.», підпис: «Рідкісні українські слова — щодня в кишені».

ПРАВИЛА
- Лише справжні українські слова зі значенням за СУМ-11 / Горохом. Не вигадуй слів і значень. Якщо не впевнений у слові — візьми інше. У полі check напиши, що редакторці варто перевірити (значення, наголос, приклад).
- Слова неочевидні: не «навзаєм», не «дякую». Хороші приклади: лабардан, опецьок, бундючний, гризота, суходріб.
- Ніде не згадуй ШІ, нейромережі чи Claude — ні в кадрах, ні в підписі.
- Текст у кадрі короткий: до 12 слів на кадр. Мова жива, тепла, трохи іронічна, без канцеляриту і пафосу.
- Остання сцена — end.
- Підпис (caption) для Instagram / TikTok: 1–3 короткі речення + заклик відкрити слово в застосунку. Хештеги — українські й тематичні, 4–8 шт.
- references — 2–4 конкретні орієнтири для монтажу чи стилю (який прийом, ритм, настрій узяти; якщо є референси — що саме з них узято). Не вигадуй назв акаунтів.

ФОРМАТИ (format)
${Object.entries(FORMATS)
  .filter(([key]) => key !== 'auto')
  .map(([key, format]) => `- ${key} («${format.name}»): ${format.about}`)
  .join('\n')}

СЦЕНИ (spec.scenes[]): {type, text, sub, options[], correct, dur, mascot}
- type: text | shout | tiles | quote | question | meaning | stress | fix | end
- text: головний текст; у quote слово виділяй [квадратними дужками], пропущене слово — ___ ; у stress наголошену голосну пиши ВЕЛИКОЮ; у tiles і shout — одне слово.
- sub: другорядний текст (значення, пояснення, правильна відповідь).
- options: варіанти для question (3 шт.), мітки для fix (2 шт.), текст бейджа для end (["Скоро в App Store"]).
- correct: номер правильного варіанта в question, від 0.
- dur: секунди (text 2–2.5, shout 2.5–3, tiles 2.5–3.5, quote 3.5–4.5, question 5–6, meaning 3.5–4.5, stress 3–3.5, fix 4.5–5, end 3).
- mascot: "" | waits | shouts | happy | surprised | cringes | sad | celebrates | sleeps — Рупор у кутку кадру (для text, quote, question, meaning, stress, fix).
spec також має: aspect ("9:16" | "4:5" | "16:9"), theme ("light" кремова | "dark" чорна), bed ("pad" спокійна підкладка | "beat" ритм | "none").

ВІДПОВІДЬ — лише JSON без пояснень і без markdown:
{"variants":[{"title":"","format":"","why":"чому це спрацює, 1–2 речення","caption":"","hashtags":["#…"],"references":["…"],"check":"","spec":{"aspect":"","theme":"","bed":"","scenes":[…]}}]}`;

/** A rated Request, as a lesson for the next scenarios. */
export interface Lesson {
  readonly verdict: 'good' | 'bad';
  readonly idea: string;
  readonly title: string;
  readonly format: Format;
  readonly reason: string;
}

const TONES: Record<Brief['tone'], string> = {
  auto: 'обери сам',
  funny: 'смішно',
  warm: 'тепло',
  ironic: 'іронічно',
  serious: 'серйозно, без жартів',
};
const LENGTHS: Record<Brief['length'], string> = {
  short: '10–15 с',
  medium: '15–20 с',
  long: '20–25 с',
};
const MASCOT: Record<Brief['mascot'], string> = {
  auto: 'як пасує',
  lots: 'Рупор у більшості кадрів, емоційний',
  little: 'Рупор лише в одному-двох кадрах',
  none: 'без Рупора в кутку (mascot ""), лише в кінцівці',
};
const BEDS: Record<Brief['bed'], string> = {
  auto: 'обери сам',
  pad: 'pad',
  beat: 'beat',
  none: 'none',
};

function lessonsOf(lessons: readonly Lesson[]): string {
  if (lessons.length === 0) return 'Оцінок ще немає.';
  return lessons
    .map(
      (lesson) =>
        `${lesson.verdict === 'good' ? 'ВДАЛЕ' : 'НЕВДАЛЕ'} | ${FORMATS[lesson.format].name} | «${lesson.title}» | ідея: ${lesson.idea.slice(0, 120)}${lesson.reason === '' ? '' : ` | чому: ${lesson.reason}`}`,
    )
    .join('\n');
}

function briefOf(brief: Brief, refNames: readonly string[]): string {
  return [
    `Ідея: «${brief.idea}»`,
    brief.word === '' ? '' : `Слово: «${brief.word}»`,
    `Формат: ${brief.format === 'auto' ? 'обери найкращий сам, варіанти можуть мати різні формати' : `${brief.format} («${FORMATS[brief.format].name}») для всіх трьох`}`,
    `Тон: ${TONES[brief.tone]}. Тривалість: ${LENGTHS[brief.length]}.`,
    `Кадр: ${brief.aspect}. Тема: ${brief.theme === 'auto' ? 'обери сам' : brief.theme}. Музика (bed): ${BEDS[brief.bed]}.`,
    `Рупор: ${MASCOT[brief.mascot]}.`,
    brief.links.length === 0 ? '' : `Посилання-референси: ${brief.links.join(' ')}`,
    refNames.length === 0
      ? ''
      : `Помічниця додала референси: ${refNames.join(', ')}. Картинки — у цьому повідомленні: врахуй їхній настрій, композицію і темп.`,
  ]
    .filter(Boolean)
    .join('\n');
}

const lessonsBlock = (lessons: readonly Lesson[]) =>
  `ДОСВІД КОМАНДИ (оцінки попередніх відео — повторюй вдале, уникай невдалого):\n${lessonsOf(lessons)}`;

/** The task of three scenarios for a brief. */
export function generationTask(
  brief: Brief,
  refNames: readonly string[],
  lessons: readonly Lesson[],
): string {
  return `${lessonsBlock(lessons)}\n\nЗАВДАННЯ: дай 3 різні варіанти відео за заявкою помічниці.\n${briefOf(brief, refNames)}`;
}

/** The task of one scenario reworked by the note. */
export function editTask(
  brief: Brief,
  variant: Variant,
  note: string,
  lessons: readonly Lesson[],
): string {
  const current = JSON.stringify({
    title: variant.title,
    format: variant.format,
    caption: variant.caption,
    hashtags: variant.hashtags,
    spec: variant.spec,
  });
  return `${lessonsBlock(lessons)}\n\nЗАВДАННЯ: переробити один варіант за коментарем помічниці. Поверни JSON {"variants":[ОДИН варіант]} у тому ж форматі.\n${briefOf(brief, [])}\nПоточний варіант: ${current}\nКоментар: «${note}»`;
}

/** The variants of Claude's reply, or none when it holds no JSON of them. */
export function variantsOf(reply: string): unknown[] {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end < start) return [];
  try {
    const parsed: unknown = JSON.parse(reply.slice(start, end + 1));
    if (typeof parsed !== 'object' || parsed === null || !('variants' in parsed)) return [];
    return Array.isArray(parsed.variants) ? parsed.variants : [];
  } catch {
    return [];
  }
}
