import {
  type Format,
  FORMATS,
  type Generation,
  type GenerationRequest,
  LENGTHS,
  MASCOT_PLANS,
  MAX_REFERENCES,
  type Reference,
  REFERENCE_BYTES,
  type Subject,
  TONES,
  type WordHit,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Fragment,
  type ReactNode,
  type SubmitEvent,
  useDeferredValue,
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
  SoftButton,
  useWide,
} from '../../components/kit';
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
  const [q, setQ] = useState('');
  const deferred = useDeferredValue(q.trim());
  const hits = useQuery({
    queryKey: ['studio', 'words', deferred],
    queryFn: () => api.words(deferred),
    enabled: deferred !== '' && picked === null,
  });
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
  return (
    <div>
      <input
        type="search"
        aria-label="Пошук у базі SLOVO"
        placeholder="Пошук у базі SLOVO"
        enterKeyHint="search"
        className={`${inputClass} h-[52px]`}
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
        }}
      />
      {hits.data !== undefined && (
        <div className="mt-2 max-h-[236px] overflow-y-auto rounded-[14px] bg-surface">
          {hits.data.map((hit) => (
            <button
              key={hit.wordId}
              type="button"
              className="flex min-h-[58px] w-full flex-col items-start gap-0.5 border-b border-border px-4 py-2.5 text-left last:border-b-0"
              onClick={() => {
                onPick(hit);
                setQ('');
              }}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-display text-[15px] font-semibold">{hit.lemma}</span>
                {hit.lastVideoAt !== null && <UsedBadge />}
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">{hit.definition}</span>
            </button>
          ))}
          {hits.data.length === 0 && (
            <div className="flex flex-col items-start gap-2 px-4 py-3.5">
              <p className="text-[15px] text-muted-foreground">Такого слова в базі немає.</p>
              <SoftButton
                type="button"
                onClick={() => {
                  onIdea(q.trim());
                }}
              >
                Зробити як вільну ідею
              </SoftButton>
            </div>
          )}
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
  const [url, setUrl] = useState('');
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
  const [mode, setMode] = useState<'word' | 'idea'>('word');
  const [word, setWord] = useState<WordHit | null>(null);
  const [idea, setIdea] = useState('');
  const [tone, setTone] = useState<GenerationRequest['tone']>('auto');
  const [length, setLength] = useState<GenerationRequest['length']>('medium');
  const [format, setFormat] = useState<GenerationRequest['format']>('auto');
  const [mascot, setMascot] = useState<GenerationRequest['mascot']>('auto');
  const [notes, setNotes] = useState('');
  const [references, setReferences] = useState<Reference[]>([]);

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
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: SPEND_KEY });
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
      </form>
    </Screen>
  );
}

const NEXT_NOTE = 'Розмір, звуки й музика — далі, у сценаріях.';

const subjectLine = (subject: Subject) => (subject.kind === 'word' ? subject.lemma : subject.text);
