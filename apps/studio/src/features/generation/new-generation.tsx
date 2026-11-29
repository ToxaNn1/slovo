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
import { type ReactNode, type SubmitEvent, useDeferredValue, useId, useState } from 'react';

import { Button } from '../../components/ui/button';
import { SPEND_KEY } from '../spend/spend-line';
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

export const fieldClass =
  'w-full rounded-[10px] border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-ring';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  nameOf,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  nameOf: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <select
        className={fieldClass}
        value={value}
        onChange={(event) => {
          const picked = options.find((option) => option === event.target.value);
          if (picked !== undefined) onChange(picked);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {nameOf(option)}
          </option>
        ))}
      </select>
    </Field>
  );
}

const FORMAT_OPTIONS = Object.keys(FORMATS).filter((key): key is Format => key in FORMATS);

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });

function WordSearch({
  api,
  picked,
  onPick,
}: {
  api: Pick<GenerationApi, 'words'>;
  picked: WordHit | null;
  onPick: (hit: WordHit | null) => void;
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
      <div className="flex items-center justify-between gap-3 rounded-[10px] border border-primary-line bg-surface p-3">
        <div className="min-w-0">
          <p className="font-medium text-foreground">{picked.lemma}</p>
          <p className="truncate text-sm text-muted-foreground">{picked.definition}</p>
        </div>
        <Button
          variant="ghost"
          type="button"
          className="h-11"
          onClick={() => {
            onPick(null);
          }}
        >
          Змінити
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Field label="Пошук слова">
        <input
          type="search"
          className={fieldClass}
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
          }}
          placeholder="Почни вводити слово"
        />
      </Field>
      {hits.data?.length === 0 && <p className="text-sm text-subtle">У базі такого слова немає.</p>}
      <ul className="flex flex-col gap-1">
        {hits.data?.map((hit) => (
          <li key={hit.wordId}>
            <button
              type="button"
              className="flex min-h-11 w-full flex-col items-start rounded-[10px] px-3 py-2 text-left hover:bg-sunk"
              onClick={() => {
                onPick(hit);
                setQ('');
              }}
            >
              <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                {hit.lemma}
                {hit.lastVideoAt !== null && (
                  <span className="rounded-md bg-warn-soft px-1.5 py-0.5 text-xs font-normal text-warn">
                    вже було відео · {day(hit.lastVideoAt)}
                  </span>
                )}
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">{hit.definition}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const referenceName = (reference: Reference) =>
  reference.kind === 'link'
    ? reference.url
    : reference.kind === 'video'
      ? `${reference.name} · кадрів: ${String(reference.frames)}`
      : reference.name;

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
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm text-muted-foreground">
        Референси ({references.length} з {MAX_REFERENCES})
      </legend>
      <ul className="flex flex-col gap-1">
        {references.map((reference, at) => (
          <li
            key={`${String(at)}-${referenceName(reference)}`}
            className="flex items-center justify-between gap-2 rounded-[10px] bg-sunk px-3 py-1"
          >
            <span className="min-w-0 truncate text-sm">{referenceName(reference)}</span>
            <Button
              variant="ghost"
              type="button"
              className="h-11 shrink-0"
              aria-label={`Прибрати ${referenceName(reference)}`}
              onClick={() => {
                onChange(references.filter((_, kept) => kept !== at));
              }}
            >
              ✕
            </Button>
          </li>
        ))}
      </ul>
      {!full && (
        <>
          <label
            htmlFor={fileId}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border border-dashed border-border-strong text-sm text-foreground hover:bg-sunk"
          >
            {upload.isPending ? 'Готую файл…' : 'Додати зображення чи відео'}
          </label>
          <input
            id={fileId}
            type="file"
            accept="image/*,video/*"
            className="sr-only"
            disabled={upload.isPending}
            onChange={(event) => {
              addFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <p className="text-xs text-subtle">Відео ріжемо на кадри: 1 на секунду, до 60.</p>
          <div className="flex gap-2">
            <input
              type="url"
              aria-label="Посилання"
              placeholder="https://…"
              className={fieldClass}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
              }}
            />
            <Button
              variant="secondary"
              type="button"
              className="h-11 shrink-0"
              disabled={url.trim() === ''}
              onClick={addLink}
            >
              Додати
            </Button>
          </div>
        </>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** The progress while Claude writes: the call takes up to a minute. */
export function Writing({ text }: { text: string }) {
  return (
    <div role="status" className="flex flex-col gap-2 rounded-[10px] bg-surface p-4">
      <p className="text-sm text-foreground">{text}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-sunk">
        <div className="h-full w-1/3 animate-pulse rounded-full bg-primary" />
      </div>
    </div>
  );
}

/** The words of a refused or failed call to Claude, or null when the Generation is ready. */
export const problemOf = (result: GenerationResult | undefined) =>
  result === undefined || result.kind === 'ready' ? null : result.message;

/** A new Generation: a Word of our database or a free idea, its knobs and references. */
export function NewGeneration({
  api,
  cutFrames = canvasFrameCutter,
  onReady,
}: {
  api: GenerationApi;
  cutFrames?: FrameCutter;
  onReady: (generation: Generation) => void;
}) {
  const queryClient = useQueryClient();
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
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    if (subject === null) return;
    generate.mutate({ subject, tone, length, format, mascot, notes: notes.trim(), references });
  };
  const problem = problemOf(generate.data);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div
        role="group"
        aria-label="Про що відео"
        className="grid grid-cols-2 gap-1 rounded-xl bg-sunk p-1"
      >
        {(['word', 'idea'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={mode === kind}
            className="min-h-11 rounded-[10px] text-sm aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:shadow-sm"
            onClick={() => {
              setMode(kind);
            }}
          >
            {kind === 'word' ? 'Слово з бази' : 'Своє слово чи ідея'}
          </button>
        ))}
      </div>
      {mode === 'word' ? (
        <WordSearch api={api} picked={word} onPick={setWord} />
      ) : (
        <Field label="Слово чи ідея">
          <textarea
            className={fieldClass}
            rows={3}
            maxLength={2000}
            value={idea}
            onChange={(event) => {
              setIdea(event.target.value);
            }}
          />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Choice
          label="Тон"
          value={tone}
          options={TONES}
          nameOf={(key) => TONE_NAMES[key]}
          onChange={setTone}
        />
        <Choice
          label="Довжина"
          value={length}
          options={LENGTHS}
          nameOf={(key) => LENGTH_NAMES[key]}
          onChange={setLength}
        />
        <Choice
          label="Формат"
          value={format}
          options={FORMAT_OPTIONS}
          nameOf={(key) => FORMATS[key].name}
          onChange={setFormat}
        />
        <Choice
          label="Рупор"
          value={mascot}
          options={MASCOT_PLANS}
          nameOf={(key) => MASCOT_NAMES[key]}
          onChange={setMascot}
        />
      </div>
      <Field label="Побажання">
        <textarea
          className={fieldClass}
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
          }}
        />
      </Field>
      <References
        api={api}
        cutFrames={cutFrames}
        references={references}
        onChange={setReferences}
      />
      {generate.isPending && <Writing text="Claude пише 3 сценарії… це до хвилини." />}
      {problem !== null && (
        <p role="alert" className="rounded-[10px] bg-destructive-soft p-3 text-sm text-destructive">
          {problem}
        </p>
      )}
      {generate.isError && (
        <p role="alert" className="rounded-[10px] bg-destructive-soft p-3 text-sm text-destructive">
          Сервер не відповів. Спробуй ще раз.
        </p>
      )}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] -mx-4 bg-background/90 px-4 py-3 backdrop-blur">
        <Button
          type="submit"
          className="h-12 w-full text-base"
          disabled={subject === null || generate.isPending}
        >
          Згенерувати 3 сценарії
        </Button>
      </div>
    </form>
  );
}
