import {
  POST_DEFAULT_WORDS,
  POST_DEFAULTS,
  POST_MAX_WORDS,
  postBand,
  type PostItem,
  type PostWordDraft,
  type PostWordTexts,
  type WordHit,
  type WordPostCarousel,
  WordPostCarouselSchema,
} from '@slovo/contracts/studio';
import { postSlides, type WordPostProps } from '@slovo/studio-scenes/post-slides';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ComponentType, type ReactNode, useState } from 'react';

import {
  Banner,
  BigButton,
  Chip,
  inputClass,
  Screen,
  SectionLabel,
  SoftButton,
} from '../../components/kit';
import { cn } from '../../lib/utils';
import type { PostApi } from './post-api';

const POSTS_KEY = ['studio', 'posts'] as const;

/** One Word slide being edited: its texts, its Rarity, and its band (`null` keeps the default). */
interface Slot {
  readonly key: string;
  readonly wordId: string;
  readonly rarity: number;
  readonly texts: PostWordTexts;
  readonly band: string | null;
}

const slotOf = (draft: PostWordDraft): Slot => ({
  key: crypto.randomUUID(),
  wordId: draft.wordId,
  rarity: draft.rarity,
  texts: draft.word,
  band: null,
});

const letters = (text: string) => Array.from(text);

/** The carousel the page holds, every band filled. */
function carouselOf(cover: string, slots: readonly Slot[], slogan: string, date: string) {
  return {
    cover,
    words: slots.map((slot, at) => ({
      ...slot.texts,
      band: slot.band ?? postBand(slot.rarity, at, slots.length),
    })),
    slogan,
    date,
  } satisfies WordPostCarousel;
}

/** One slide drawn at a small size; the studio passes `WordPost` on Remotion's thumbnail. */
export type SlidePreview = ComponentType<{ slide: WordPostProps }>;

const GROUP_STATE: Record<PostItem['group'], string> = {
  sent: 'Надіслано в групу альбомом файлів, без стиснення.',
  failed: 'Telegram не прийняв альбом.',
  off: 'Група не налаштована: забери слайди тут.',
};

/**
 * «Пост»: a carousel of our Words in the `WordPost` design. Words come from
 * the base, by search or by «Згенерувати підбірку» on a theme; every text,
 * the Stress and the band stay editable; «Зробити пост» draws the PNGs on
 * the server and posts them to the group.
 */
export function PostPage({
  api,
  words,
  Slide,
  modes,
}: {
  api: PostApi;
  /** Words of our database like `q` (the Generation's search). */
  words: (q: string) => Promise<WordHit[]>;
  Slide: SlidePreview;
  modes?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [cover, setCover] = useState<string>(POST_DEFAULTS.cover);
  const [slogan, setSlogan] = useState<string>(POST_DEFAULTS.slogan);
  const [date, setDate] = useState<string>(POST_DEFAULTS.date);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [theme, setTheme] = useState('');
  const [count, setCount] = useState(POST_DEFAULT_WORDS);
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<PostItem | null>(null);

  const hits = useQuery({
    queryKey: ['studio', 'words', q],
    queryFn: () => words(q),
    enabled: q.trim().length >= 2,
  });
  const posts = useQuery({ queryKey: POSTS_KEY, queryFn: () => api.posts() });

  const add = useMutation({
    mutationFn: (wordId: string) => api.postWord(wordId),
    onSuccess: (draft) => {
      setSlots((old) => (old.length >= POST_MAX_WORDS ? old : [...old, slotOf(draft)]));
      setQ('');
    },
    onError: () => {
      setProblem('Не вдалося взяти слово з бази.');
    },
  });
  const pick = useMutation({
    mutationFn: () => api.pickPost(theme.trim(), count),
    onMutate: () => {
      setProblem(null);
    },
    onSuccess: (result) => {
      if (result.kind === 'failed') {
        setProblem(result.message);
        return;
      }
      setCover(result.value.cover);
      setSlots(result.value.words.map(slotOf));
    },
    onError: () => {
      setProblem('Сервер не відповів. Спробуй ще раз.');
    },
  });
  const make = useMutation({
    mutationFn: (carousel: WordPostCarousel) => api.makePost(carousel),
    onMutate: () => {
      setProblem(null);
    },
    onSuccess: (result) => {
      if (result.kind === 'failed') {
        setProblem(result.message);
        return;
      }
      setMade(result.value);
      void queryClient.invalidateQueries({ queryKey: POSTS_KEY });
    },
    onError: () => {
      setProblem('Сервер не відповів. Спробуй ще раз.');
    },
  });
  const resend = useMutation({
    mutationFn: (id: string) => api.postToGroup(id),
    onSuccess: (item) => {
      setMade(item);
      void queryClient.invalidateQueries({ queryKey: POSTS_KEY });
    },
  });

  const carousel = carouselOf(cover, slots, slogan, date);
  const valid = WordPostCarouselSchema.safeParse(carousel).success;
  const change = (key: string, next: (slot: Slot) => Slot) => {
    setSlots((old) => old.map((slot) => (slot.key === key ? next(slot) : slot)));
  };
  const move = (at: number, by: -1 | 1) => {
    setSlots((old) => {
      const next = [...old];
      const [slot] = next.splice(at, 1);
      if (slot !== undefined) next.splice(at + by, 0, slot);
      return next;
    });
  };

  return (
    <Screen
      title="Пост"
      sub="Карусель 1080×1350 у дизайні слів"
      tools={modes}
      bar={
        <>
          <BigButton
            type="button"
            disabled={!valid || make.isPending}
            onClick={() => {
              make.mutate(carousel);
            }}
          >
            {make.isPending ? 'Малюємо слайди…' : 'Зробити пост'}
          </BigButton>
          {made !== null && (
            <MadePost
              post={made}
              resending={resend.isPending}
              onResend={() => {
                resend.mutate(made.id);
              }}
            />
          )}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {problem !== null && <Banner tone="destructive" title={problem} />}

        <section aria-label="Підбірка за темою" className="flex flex-col gap-2">
          <SectionLabel note="Claude обере з наших слів">Підбірка за темою</SectionLabel>
          <input
            aria-label="Тема"
            className={cn(inputClass, 'h-12')}
            placeholder="Напр.: тварини, кухня, погода"
            value={theme}
            onChange={(event) => {
              setTheme(event.target.value);
            }}
          />
          <div role="group" aria-label="Скільки слів" className="flex flex-wrap gap-1.5">
            {Array.from({ length: POST_MAX_WORDS }, (_, at) => at + 1).map((n) => (
              <Chip
                key={n}
                on={n === count}
                className="min-w-11 px-0"
                onClick={() => {
                  setCount(n);
                }}
              >
                {n}
              </Chip>
            ))}
          </div>
          <SoftButton
            type="button"
            disabled={theme.trim().length < 2 || pick.isPending}
            onClick={() => {
              pick.mutate();
            }}
          >
            {pick.isPending ? 'Claude обирає…' : 'Згенерувати підбірку'}
          </SoftButton>
        </section>

        <Field label="Обкладинка" value={cover} onChange={setCover} multiline />

        <section aria-label="Слова" className="flex flex-col gap-3">
          <SectionLabel note={`${String(slots.length)} / ${String(POST_MAX_WORDS)}`}>
            Слова
          </SectionLabel>
          {slots.map((slot, at) => (
            <WordSlot
              key={slot.key}
              slot={slot}
              band={carousel.words[at]?.band ?? ''}
              first={at === 0}
              last={at === slots.length - 1}
              onChange={(next) => {
                change(slot.key, next);
              }}
              onMove={(by) => {
                move(at, by);
              }}
              onRemove={() => {
                setSlots((old) => old.filter((given) => given.key !== slot.key));
              }}
            />
          ))}
          {slots.length < POST_MAX_WORDS && (
            <div className="flex flex-col gap-1.5">
              <input
                aria-label="Додати слово"
                className={cn(inputClass, 'h-12')}
                placeholder="Знайти слово в базі"
                value={q}
                onChange={(event) => {
                  setQ(event.target.value);
                }}
              />
              {q.trim().length >= 2 && (
                <ul
                  aria-label="Знайдені слова"
                  className="flex flex-col rounded-2xl bg-surface px-2"
                >
                  {(hits.data ?? []).slice(0, 8).map((hit) => (
                    <li key={hit.wordId} className="border-b border-border last:border-b-0">
                      <button
                        type="button"
                        className="flex min-h-11 w-full flex-col items-start py-1.5 text-left"
                        disabled={slots.some((slot) => slot.wordId === hit.wordId) || add.isPending}
                        onClick={() => {
                          add.mutate(hit.wordId);
                        }}
                      >
                        <span className="font-semibold">{hit.lemma}</span>
                        <span className="line-clamp-1 text-xs text-subtle">{hit.definition}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section aria-label="Останній слайд" className="flex flex-col gap-2">
          <SectionLabel>Останній слайд</SectionLabel>
          <Field label="Гасло" value={slogan} onChange={setSlogan} />
          <Field label="App Store ·" value={date} onChange={setDate} />
        </section>

        <section aria-label="Слайди" className="flex flex-col gap-2">
          <SectionLabel note="такими їх намалює сервер">Слайди</SectionLabel>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {postSlides(carousel).map((slide, at) => (
              <div key={at} className="overflow-hidden rounded-xl border border-border">
                <Slide slide={slide} />
              </div>
            ))}
          </div>
        </section>

        {posts.data !== undefined && posts.data.length > 0 && (
          <section aria-label="Зроблені пости" className="flex flex-col gap-2">
            <SectionLabel>Зроблені пости</SectionLabel>
            <ul className="flex flex-col rounded-[20px] bg-surface px-3 py-1">
              {posts.data.map((post) => (
                <li
                  key={post.id}
                  className="flex min-h-14 items-center gap-3 border-b border-border py-2 last:border-b-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{post.carousel.cover}</span>
                    <span className="block truncate text-xs text-subtle">
                      {post.carousel.words.map(({ word }) => word).join(', ')}
                    </span>
                  </span>
                  <a href={post.zip} download className="text-sm font-semibold text-primary">
                    ZIP
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Screen>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-subtle">{label}</span>
      {multiline ? (
        <textarea
          className={cn(inputClass, 'min-h-20 py-2.5')}
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      ) : (
        <input
          className={cn(inputClass, 'h-11')}
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </label>
  );
}

function WordSlot({
  slot,
  band,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  slot: Slot;
  band: string;
  first: boolean;
  last: boolean;
  onChange: (next: (slot: Slot) => Slot) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { texts } = slot;
  const text = (field: keyof Omit<PostWordTexts, 'stress'>) => (value: string) => {
    onChange((old) => {
      const next = { ...old.texts, [field]: value };
      // A shorter word keeps its Stress on its last letter.
      const stress = Math.max(0, Math.min(next.stress, letters(next.word).length - 1));
      return { ...old, texts: { ...next, stress } };
    });
  };
  return (
    <article aria-label={texts.word} className="flex flex-col gap-2 rounded-[20px] bg-surface p-3">
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate font-display text-lg font-semibold">
          {texts.word}
        </span>
        <SoftButton
          type="button"
          aria-label="Вище"
          disabled={first}
          onClick={() => {
            onMove(-1);
          }}
        >
          ↑
        </SoftButton>
        <SoftButton
          type="button"
          aria-label="Нижче"
          disabled={last}
          onClick={() => {
            onMove(1);
          }}
        >
          ↓
        </SoftButton>
        <SoftButton type="button" aria-label="Прибрати" onClick={onRemove}>
          ✕
        </SoftButton>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-subtle">Смуга</span>
        <span className="flex gap-1.5">
          <input
            className={cn(inputClass, 'h-11 bg-sunk')}
            value={band}
            onChange={(event) => {
              const value = event.target.value;
              onChange((old) => ({ ...old, band: value }));
            }}
          />
          {slot.band !== null && (
            <SoftButton
              type="button"
              onClick={() => {
                onChange((old) => ({ ...old, band: null }));
              }}
            >
              Як було
            </SoftButton>
          )}
        </span>
      </label>
      <Field label="Слово" value={texts.word} onChange={text('word')} />
      <div role="group" aria-label="Наголос" className="flex flex-wrap gap-1">
        {letters(texts.word).map((letter, at) => (
          <Chip
            key={at}
            on={at === texts.stress}
            className="min-h-9 min-w-9 px-0"
            onClick={() => {
              onChange((old) => ({ ...old, texts: { ...old.texts, stress: at } }));
            }}
          >
            {letter}
          </Chip>
        ))}
      </div>
      <Field label="Частина мови" value={texts.pos} onChange={text('pos')} />
      <Field label="Значення" value={texts.meaning} onChange={text('meaning')} multiline />
      <Field label="Приклад" value={texts.example} onChange={text('example')} multiline />
      <Field label="Автор" value={texts.author} onChange={text('author')} />
    </article>
  );
}

function MadePost({
  post,
  resending,
  onResend,
}: {
  post: PostItem;
  resending: boolean;
  onResend: () => void;
}) {
  return (
    <div role="status" className="flex flex-col gap-2 text-sm">
      <p>{GROUP_STATE[post.group]}</p>
      <div className="flex flex-wrap gap-2">
        <a href={post.zip} download className="font-semibold text-primary">
          Завантажити ZIP
        </a>
        {post.slides.map((url, at) => (
          <a key={url} href={url} target="_blank" rel="noreferrer" className="text-primary">
            {at + 1}
          </a>
        ))}
      </div>
      {post.group === 'failed' && (
        <SoftButton type="button" disabled={resending} onClick={onResend}>
          Надіслати в групу ще раз
        </SoftButton>
      )}
    </div>
  );
}
