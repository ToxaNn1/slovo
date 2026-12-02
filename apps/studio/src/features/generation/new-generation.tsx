import {
  type Format,
  FORMATS,
  type Generation,
  type GenerationRequest,
  GenerationRequestSchema,
  LENGTHS,
  MASCOT_PLANS,
  MAX_REFERENCES,
  type Reference,
  REFERENCE_BYTES,
  ReferenceSchema,
  type Subject,
  TONES,
  type WordHit,
  WordHitSchema,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Fragment,
  type ReactNode,
  type SubmitEvent,
  useDeferredValue,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import {
  BigButton,
  Chip,
  ChipChoice,
  inputClass,
  RuporBadge,
  Screen,
  SectionLabel,
  useWide,
} from '../../components/kit';
import {
  ClearDraft,
  listOf,
  oneOf,
  orNull,
  schema,
  text as anyText,
  useDraftState,
} from '../../lib/drafts';
import { SPEND_KEY, SpendLine, spendLimit, useSpend } from '../spend/spend-line';
import type { GenerationApi, GenerationResult } from './generation-api';
import { canvasFrameCutter, type FrameCutter } from './video-frames';

const TONE_NAMES: Record<(typeof TONES)[number], string> = {
  auto: 'Авто',
  funny: 'Смішно',
  warm: 'Тепло',
  ironic: 'Іронічно',
  serious: 'Серйозно',
};
const LENGTH_NAMES: Record<(typeof LENGTHS)[number], string> = {
  short: 'Коротке',
  medium: 'Середнє',
  long: 'Довге',
};
const MASCOT_NAMES: Record<(typeof MASCOT_PLANS)[number], string> = {
  auto: 'Авто',
  lots: 'Багато',
  little: 'Трохи',
  none: 'Без Рупора',
};

/** A text field on the boards' flat surface. */
export const fieldClass = `${inputClass} py-3`;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col">
      <SectionLabel>{label}</SectionLabel>
      {children}
    </label>
  );
}

const FORMAT_OPTIONS = Object.keys(FORMATS).filter((key): key is Format => key in FORMATS);

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });

/** «вже було у відео»: a Word that already had a video, with its day. */
function UsedBadge({ at }: { at?: string }) {
  return (
    <span className="rounded-full bg-[color-mix(in_oklch,var(--warn)_20%,transparent)] px-2.5 py-1 text-[13px] font-medium">
      {at === undefined ? 'вже було у відео' : `вже було у відео · ${day(at)}`}
    </span>
  );
}

const SUGGEST_NOTE = 'Ще не було у відео';

/** One option of the search popup: a Word of the database, or the typed text as a free idea. */
type SearchOption = { kind: 'word'; hit: WordHit } | { kind: 'idea'; text: string };

/**
 * The Word search: a popup under the field, Google-like. On focus it suggests
 * Words that had no video yet; typing finds Words like the text, typos too,
 * and always offers the text as a free idea last. Arrows and Enter pick,
 * Escape and a click outside close.
 */
function WordSearch({
  api,
  picked,
  onPick,
  onIdea,
}: {
  api: Pick<GenerationApi, 'words'>;
  picked: WordHit | null;
  onPick: (hit: WordHit | null) => void;
  onIdea: (text: string) => void;
}) {
  const [q, setQ] = useDraftState('new', 'search', '', anyText);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // «Змінити» asks for the field's focus once it mounts again.
  const refocus = useRef(false);
  const text = q.trim();
  const deferred = useDeferredValue(text);
  const hits = useQuery({
    queryKey: ['studio', 'words', deferred],
    queryFn: () => api.words(deferred),
    enabled: open && picked === null,
    placeholderData: (previous) => previous,
  });
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && box.current?.contains(event.target) !== true) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [open]);
  useEffect(() => {
    if (picked === null && refocus.current) {
      refocus.current = false;
      field.current?.focus();
    }
  }, [picked]);
  if (picked !== null) {
    return (
      <div className="flex flex-col gap-1.5 rounded-[18px] bg-surface px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <p className="font-display text-[26px] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
            {picked.lemma}
          </p>
          <button
            type="button"
            className="-mt-2 -mr-2 h-11 flex-none px-2.5 text-[15px] font-semibold text-primary"
            onClick={() => {
              refocus.current = true;
              onPick(null);
            }}
          >
            Змінити
          </button>
        </div>
        <p className="text-[15px] text-muted-foreground">{picked.definition}</p>
        {picked.lastVideoAt !== null && (
          <span className="mt-1 self-start">
            <UsedBadge at={picked.lastVideoAt} />
          </span>
        )}
      </div>
    );
  }
  const shown = hits.data;
  const options: SearchOption[] = [
    ...(shown ?? []).map((hit) => ({ kind: 'word' as const, hit })),
    ...(text === '' ? [] : [{ kind: 'idea' as const, text }]),
  ];
  const expanded = open && (options.length > 0 || shown !== undefined);
  const optionId = (index: number) => `${listId}-${String(index)}`;
  const choose = (option: SearchOption) => {
    setOpen(false);
    setActive(-1);
    setQ('');
    if (option.kind === 'word') onPick(option.hit);
    else onIdea(option.text);
  };
  return (
    <div ref={box} className="relative">
      <input
        ref={field}
        type="search"
        role="combobox"
        aria-label="Пошук у базі SLOVO"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        placeholder="Пошук у базі SLOVO"
        enterKeyHint="search"
        autoComplete="off"
        className={`${inputClass} h-[52px]`}
        value={q}
        onFocus={() => {
          setOpen(true);
        }}
        onChange={(event) => {
          setQ(event.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (open) event.preventDefault();
            setOpen(false);
            setActive(-1);
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) {
              setOpen(true);
              return;
            }
            const step = event.key === 'ArrowDown' ? 1 : -1;
            const count = options.length;
            if (count > 0)
              setActive((at) => (at < 0 && step < 0 ? count - 1 : (at + step + count) % count));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            const option = options[active];
            if (expanded && option !== undefined) choose(option);
          }
        }}
      />
      {expanded && (
        <div
          id={listId}
          role="listbox"
          aria-label={text === '' ? SUGGEST_NOTE : 'Слова з бази'}
          className="absolute inset-x-0 top-full z-20 mt-2 max-h-[360px] overflow-y-auto rounded-[14px] bg-surface shadow-[0_8px_28px_rgb(0_0_0/.28)]"
        >
          {text === '' && (
            <p
              role="presentation"
              className="px-4 pt-3 pb-1 font-mono text-xs text-subtle uppercase"
            >
              {SUGGEST_NOTE}
            </p>
          )}
          {text !== '' && !hits.isPlaceholderData && shown?.length === 0 && (
            <p role="presentation" className="px-4 pt-3 pb-1 text-[15px] text-muted-foreground">
              Такого слова в базі немає.
            </p>
          )}
          {options.map((option, index) => (
            <div
              key={option.kind === 'word' ? option.hit.wordId : 'idea'}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className="flex min-h-[52px] w-full cursor-pointer flex-col justify-center gap-0.5 border-b border-border px-4 py-2 last:border-b-0 aria-selected:bg-sunk"
              onPointerDown={(event) => {
                // Keeps the focus in the field until the click picks.
                event.preventDefault();
              }}
              onPointerEnter={() => {
                setActive(index);
              }}
              onClick={() => {
                choose(option);
              }}
            >
              {option.kind === 'word' ? (
                <>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="font-display text-[15px] font-semibold">
                      {option.hit.lemma}
                    </span>
                    {option.hit.lastVideoAt !== null && <UsedBadge />}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {option.hit.definition}
                  </span>
                </>
              ) : (
                <span className="text-[15px] font-medium text-primary [overflow-wrap:anywhere]">
                  Зробити як вільну ідею «{option.text}»
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const referenceName = (reference: Reference) =>
  reference.kind === 'link' ? reference.url : reference.name;

const REFERENCE_KINDS = { image: 'ФОТО', video: 'ВІДЕО', link: 'ЛІНК' } as const;

function References({
  api,
  cutFrames,
  references,
  onChange,
}: {
  api: Pick<GenerationApi, 'uploadReference'>;
  cutFrames: FrameCutter;
  references: Reference[];
  onChange: (references: Reference[]) => void;
}) {
  const fileId = useId();
  const photo = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useDraftState('new', 'link', '', anyText);
  const [error, setError] = useState<string | null>(null);
  const full = references.length >= MAX_REFERENCES;
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.type.startsWith('video/')) {
        const frames = await cutFrames(file);
        return api.uploadReference({ kind: 'video', name: file.name, frames });
      }
      return api.uploadReference({ kind: 'image', name: file.name, file });
    },
    onSuccess: (reference) => {
      onChange([...references, reference]);
    },
    onError: () => {
      setError('Не вдалося додати файл. Спробуй інший.');
    },
  });
  const addFile = (file: File | undefined) => {
    setError(null);
    if (file === undefined) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setError('Додай зображення або відео.');
    } else if (file.type.startsWith('image/') && file.size > REFERENCE_BYTES) {
      setError('Зображення завелике: до 20 МБ.');
    } else upload.mutate(file);
  };
  const addLink = () => {
    setError(null);
    const trimmed = url.trim();
    if (!/^https?:\/\/\S+$/.test(trimmed) || trimmed.length > 500) {
      setError('Посилання має починатися з http:// або https://.');
      return;
    }
    onChange([...references, { kind: 'link', url: trimmed, note: '' }]);
    setUrl('');
    setLinkOpen(false);
  };
  const fileInput = (accept: string, ref: typeof photo, id?: string) => (
    <input
      ref={ref}
      id={id}
      type="file"
      accept={accept}
      aria-label={accept.startsWith('image') ? 'Фото' : 'Відео'}
      className="sr-only"
      disabled={upload.isPending}
      onChange={(event) => {
        addFile(event.target.files?.[0]);
        event.target.value = '';
      }}
    />
  );
  return (
    <div role="group" aria-label="Референси">
      <SectionLabel
        note={
          references.length === 0
            ? 'необов’язково'
            : `${String(references.length)} з ${String(MAX_REFERENCES)}`
        }
      >
        Референси
      </SectionLabel>
      {!full && (
        <div className="flex flex-wrap gap-2">
          {fileInput('image/*', photo, fileId)}
          {fileInput('video/*', video)}
          <Chip disabled={upload.isPending} onClick={() => photo.current?.click()}>
            + Фото
          </Chip>
          <Chip disabled={upload.isPending} onClick={() => video.current?.click()}>
            + Відео
          </Chip>
          <Chip
            on={linkOpen}
            onClick={() => {
              setLinkOpen(!linkOpen);
            }}
          >
            + Посилання
          </Chip>
        </div>
      )}
      {upload.isPending && <p className="mt-2 text-sm text-muted-foreground">Готую файл…</p>}
      {linkOpen && !full && (
        <div className="mt-2.5 flex gap-2">
          <input
            type="url"
            aria-label="Посилання"
            placeholder="https://"
            className={`${inputClass} h-12 min-w-0 flex-1 px-3.5`}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
            }}
          />
          <button
            type="button"
            className="h-12 rounded-[14px] bg-primary px-4 text-[15px] font-semibold text-primary-foreground disabled:opacity-50"
            disabled={url.trim() === ''}
            onClick={addLink}
          >
            Додати
          </button>
        </div>
      )}
      {references.length > 0 && (
        <ul className="mt-2.5 flex flex-col gap-1">
          {references.map((reference, at) => (
            <li
              key={`${String(at)}-${referenceName(reference)}`}
              className="flex min-h-12 items-center gap-2.5 rounded-xl bg-surface pl-3.5"
            >
              <span className="w-11 flex-none font-mono text-[11px] font-semibold text-primary">
                {REFERENCE_KINDS[reference.kind]}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{referenceName(reference)}</span>
              {reference.kind === 'video' && (
                <span className="flex-none font-mono text-xs text-subtle">
                  кадрів: {reference.frames}
                </span>
              )}
              <button
                type="button"
                aria-label={`Прибрати ${referenceName(reference)}`}
                className="size-11 flex-none text-xl text-muted-foreground"
                onClick={() => {
                  onChange(references.filter((_, kept) => kept !== at));
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {references.some((reference) => reference.kind === 'video') && (
        <p className="mt-2 text-sm text-pretty text-muted-foreground">
          Відео тут — лише приклад для Claude, у ролик воно не потрапить. Щоб поставити логотип на
          саме це відео, відкрий{' '}
          <Link to="/overlay" className="font-semibold text-primary underline">
            „Логотип“
          </Link>
          .
        </p>
      )}
      <p className="mt-2 text-xs text-subtle">Відео ріжемо на кадри: 1 на секунду, до 60.</p>
      {error !== null && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** The progress while Claude writes: Рупор shouts, a spinner turns. */
export function Writing({ text, note }: { text: string; note?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-[18px] bg-surface px-3.5 py-2.5">
      <RuporBadge mood="shouts" size={52} />
      <div className="flex-1">
        <p className="font-semibold">{text}</p>
        {note !== undefined && <p className="font-mono text-xs text-subtle">{note}</p>}
      </div>
      <span className="size-5 flex-none animate-spin rounded-full border-[2.5px] border-[color-mix(in_oklch,var(--info)_30%,transparent)] border-t-info" />
    </div>
  );
}

/** Three grey cards while the Scenarios are on their way. */
export function Skeletons() {
  return (
    <>
      {[0, 1, 2].map((at) => (
        <div
          key={at}
          aria-hidden
          className="flex animate-pulse flex-col gap-2.5 rounded-[18px] bg-surface p-4"
        >
          <div className="h-[18px] w-[45%] rounded-md bg-sunk" />
          <div className="h-3 w-[90%] rounded-md bg-sunk" />
          <div className="h-3 w-[70%] rounded-md bg-sunk" />
        </div>
      ))}
    </>
  );
}

/** A failed call to Claude: Рупор cringes, the reason, and a way back. */
export function Failure({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mt-6 flex flex-col items-center gap-3 rounded-[22px] bg-surface px-4 py-6 text-center"
    >
      <RuporBadge mood="cringes" size={112} />
      <p className="font-display text-xl font-semibold">{title}</p>
      <div className="text-[15px] text-pretty text-muted-foreground">{children}</div>
      {action}
    </div>
  );
}

/** The words of a refused or failed call to Claude, or null when the Generation is ready. */
export const problemOf = (result: GenerationResult | undefined) =>
  result === undefined || result.kind === 'ready' ? null : result.message;

const FORM_ID = 'new-generation';

/** A new Generation: a Word of our database or a free idea, its knobs and references. */
export function NewGeneration({
  api,
  cutFrames = canvasFrameCutter,
  onReady,
  modes,
}: {
  api: GenerationApi;
  cutFrames?: FrameCutter;
  onReady: (generation: Generation) => void;
  /** The create modes' segments on top. */
  modes?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const wide = useWide();
  const spend = useSpend(api);
  const limit = spendLimit(spend);
  const [mode, setMode] = useDraftState('new', 'mode', 'word', oneOf(['word', 'idea'] as const));
  const [word, setWord] = useDraftState<WordHit | null>(
    'new',
    'word',
    null,
    orNull(schema(WordHitSchema)),
  );
  const [idea, setIdea] = useDraftState('new', 'idea', '', anyText);
  const [tone, setTone] = useDraftState<GenerationRequest['tone']>(
    'new',
    'tone',
    'auto',
    schema(GenerationRequestSchema.shape.tone),
  );
  const [length, setLength] = useDraftState<GenerationRequest['length']>(
    'new',
    'length',
    'medium',
    schema(GenerationRequestSchema.shape.length),
  );
  const [format, setFormat] = useDraftState<GenerationRequest['format']>(
    'new',
    'format',
    'auto',
    schema(GenerationRequestSchema.shape.format),
  );
  const [mascot, setMascot] = useDraftState<GenerationRequest['mascot']>(
    'new',
    'mascot',
    'auto',
    schema(GenerationRequestSchema.shape.mascot),
  );
  const [notes, setNotes] = useDraftState('new', 'notes', '', anyText);
  const [references, setReferences] = useDraftState<Reference[]>(
    'new',
    'references',
    [],
    listOf(schema(ReferenceSchema)),
  );

  const subject: Subject | null =
    mode === 'word'
      ? word === null
        ? null
        : { kind: 'word', wordId: word.wordId, lemma: word.lemma }
      : idea.trim() === ''
        ? null
        : { kind: 'idea', text: idea.trim() };

  const generate = useMutation({
    mutationFn: (request: GenerationRequest) => api.generate(request),
    // Claude is paid even when the answer fails to arrive or to read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SPEND_KEY }),
    onSuccess: (result) => {
      if (result.kind === 'ready') onReady(result.generation);
    },
  });
  const request = (): GenerationRequest | null =>
    subject === null
      ? null
      : { subject, tone, length, format, mascot, notes: notes.trim(), references };
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const next = request();
    if (next !== null) generate.mutate(next);
  };
  const problem = problemOf(generate.data);
  const failed = problem !== null || generate.isError;

  if (generate.isPending || failed) {
    return (
      <Screen title="Сценарії" sub={subject === null ? '' : subjectLine(subject)}>
        <div className="flex flex-col gap-3">
          {generate.isPending ? (
            <>
              <Writing text="Claude пише 3 варіанти…" note="зазвичай до хвилини" />
              <Skeletons />
            </>
          ) : (
            <Failure
              title={problem === null ? 'Claude не відповів' : 'Сценаріїв не буде'}
              action={
                <>
                  <BigButton
                    type="button"
                    className="mt-1"
                    onClick={() => {
                      const next = request();
                      if (next !== null) generate.mutate(next);
                    }}
                  >
                    Спробувати ще раз
                  </BigButton>
                  <button
                    type="button"
                    className="min-h-12 text-base font-semibold text-primary"
                    onClick={() => {
                      generate.reset();
                    }}
                  >
                    Змінити параметри
                  </button>
                </>
              }
            >
              {problem ?? 'Сервер не відповів. Спробуй ще раз.'}
            </Failure>
          )}
        </div>
      </Screen>
    );
  }

  const blocked =
    limit === 'day'
      ? 'Ліміт на сьогодні вичерпано'
      : limit === 'month'
        ? 'Місячний ліміт вичерпано'
        : subject !== null
          ? null
          : mode === 'word'
            ? 'Обери слово з бази'
            : 'Напиши ідею';

  return (
    <Screen
      title="Створити"
      tools={modes}
      aside={
        <div>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Підсумок</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {(
              [
                [mode === 'word' ? 'Слово' : 'Ідея', subject === null ? '—' : subjectLine(subject)],
                ['Тон', TONE_NAMES[tone]],
                ['Довжина', LENGTH_NAMES[length]],
                ['Формат', FORMATS[format].name],
                ['Рупор', MASCOT_NAMES[mascot]],
                ['Референси', references.length === 0 ? 'немає' : String(references.length)],
              ] as const
            ).map(([term, value]) => (
              <Fragment key={term}>
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="truncate font-semibold">{value}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      }
      bar={
        <>
          {!wide && <SpendLine spend={spend} />}
          <BigButton type="submit" form={FORM_ID} disabled={blocked !== null}>
            {blocked ?? 'Згенерувати сценарії'}
          </BigButton>
          {wide && <p className="text-center text-[13px] text-subtle">{NEXT_NOTE}</p>}
        </>
      }
    >
      <form
        id={FORM_ID}
        onSubmit={onSubmit}
        className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:content-start lg:gap-x-8 lg:gap-y-6"
      >
        {limit !== null && spend !== null && (
          <div className="flex items-center gap-3 rounded-[18px] lg:col-span-2 bg-[color-mix(in_oklch,var(--warn)_16%,var(--surface))] px-3.5 py-3">
            <RuporBadge mood="sad" size={56} />
            <div className="min-w-0">
              <p className="font-semibold">
                {limit === 'day'
                  ? `На сьогодні все: ${String(spend.generationsToday)} з ${String(spend.dailyCap)}`
                  : 'Місячний бюджет вичерпано'}
              </p>
              <p className="text-sm text-pretty text-muted-foreground">
                {limit === 'day'
                  ? 'Нові генерації — завтра о 00:00. Готові відео й історія доступні.'
                  : 'Ліміт оновиться першого числа. Готові відео й історія доступні.'}
              </p>
            </div>
          </div>
        )}
        <div className="lg:col-span-2">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-sm font-semibold text-muted-foreground">Слово або ідея</span>
            <div role="group" aria-label="Про що відео" className="flex gap-1">
              {(['word', 'idea'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={mode === kind}
                  className="h-9 rounded-full bg-sunk px-3 text-[13px] font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  onClick={() => {
                    setMode(kind);
                  }}
                >
                  {kind === 'word' ? 'З бази' : 'Ідея'}
                </button>
              ))}
            </div>
          </div>
          {mode === 'word' ? (
            <WordSearch
              api={api}
              picked={word}
              onPick={setWord}
              onIdea={(text) => {
                setIdea(text);
                setMode('idea');
              }}
            />
          ) : (
            <textarea
              aria-label="Слово чи ідея"
              placeholder="Напр.: чому ми кажемо «ой» на все"
              className={`${inputClass} py-3.5 leading-[1.45]`}
              rows={3}
              maxLength={2000}
              value={idea}
              onChange={(event) => {
                setIdea(event.target.value);
              }}
            />
          )}
        </div>
        <ChipChoice
          label="Тон"
          value={tone}
          options={TONES}
          nameOf={(key) => TONE_NAMES[key]}
          onChange={setTone}
        />
        <ChipChoice
          label="Довжина"
          value={length}
          options={LENGTHS}
          nameOf={(key) => LENGTH_NAMES[key]}
          onChange={setLength}
        />
        <div className="lg:col-span-2">
          <ChipChoice
            label="Формат"
            value={format}
            options={FORMAT_OPTIONS}
            nameOf={(key) => FORMATS[key].name}
            onChange={setFormat}
          />
        </div>
        <ChipChoice
          label="Рупор"
          value={mascot}
          options={MASCOT_PLANS}
          nameOf={(key) => MASCOT_NAMES[key]}
          onChange={setMascot}
        />
        <Field label="Побажання">
          <textarea
            className={fieldClass}
            placeholder="Що врахувати, необов’язково"
            rows={2}
            maxLength={2000}
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />
        </Field>
        <div className="lg:col-span-2">
          <References
            api={api}
            cutFrames={cutFrames}
            references={references}
            onChange={setReferences}
          />
        </div>
        {!wide && <p className="text-center text-[13px] text-subtle">{NEXT_NOTE}</p>}
        <ClearDraft form="new" className="lg:col-span-2 lg:justify-self-end" />
      </form>
    </Screen>
  );
}

const NEXT_NOTE = 'Розмір, звуки й музика — далі, у сценаріях.';

const subjectLine = (subject: Subject) => (subject.kind === 'word' ? subject.lemma : subject.text);
