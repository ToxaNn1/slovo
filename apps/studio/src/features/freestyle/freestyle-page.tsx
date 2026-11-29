import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  FREESTYLE_END_CARD_SECONDS,
  FREESTYLE_MAX_SECONDS,
  FREESTYLE_MIN_SECONDS,
  FREESTYLE_SCREENSHOTS,
  type FreestyleItem,
  type FreestyleRender,
  type FreestyleVideo,
  REFERENCE_BYTES,
  type Size,
  SIZES,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { Button } from '../../components/ui/button';
import type { GenerationApi } from '../generation/generation-api';
import { fieldClass, Writing } from '../generation/new-generation';
import { Choices, Slider, Toggle } from '../overlay/overlay-page';
import { NoRecorderError } from '../render/browser-render';
import { SPEND_KEY } from '../spend/spend-line';
import type { FreestyleApi, FreestyleResult } from './freestyle-api';
import type { FreestylePreview } from './freestyle-preview';

/** Makes a free-style video in the browser: the fallback when the server cannot. */
export interface FreestyleRecorder {
  render(video: FreestyleVideo, onProgress: (progress: number) => void): Promise<Blob>;
}

/** What the screen calls: the free-style API and the screenshot upload of a Generation. */
export type FreestylePageApi = FreestyleApi & Pick<GenerationApi, 'uploadReference'>;

const usd = (value: number) => `$${String(Math.round(value * 100) / 100).replace('.', ',')}`;

const eta = (seconds: number) =>
  seconds < 60 ? 'ще < 1 хв' : `ще ≈ ${String(Math.ceil(seconds / 60))} хв`;

const renderKey = (renderId: string) => ['studio', 'freestyle-render', renderId] as const;

const inProgress = (render: FreestyleRender | undefined) =>
  render?.state.status === 'queued' || render?.state.status === 'rendering';

const alertClass = 'rounded-[10px] bg-destructive-soft p-3 text-sm text-destructive';

/** A screenshot uploaded for the module to place. */
interface Shot {
  id: string;
  name: string;
}

function Screenshots({
  api,
  shots,
  onChange,
}: {
  api: Pick<GenerationApi, 'uploadReference'>;
  shots: Shot[];
  onChange: (shots: Shot[]) => void;
}) {
  const fileId = useId();
  const [error, setError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => api.uploadReference({ kind: 'image', name: file.name, file }),
    onSuccess: (reference) => {
      if (reference.kind === 'image')
        onChange([...shots, { id: reference.id, name: reference.name }]);
    },
    onError: () => {
      setError('Не вдалося додати скриншот. Спробуй інший.');
    },
  });
  const add = (file: File | undefined) => {
    setError(null);
    if (file === undefined) return;
    if (!file.type.startsWith('image/')) setError('Скриншот має бути зображенням.');
    else if (file.size > REFERENCE_BYTES) setError('Зображення завелике: до 20 МБ.');
    else upload.mutate(file);
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm text-muted-foreground">
        Скриншоти нашого застосунку ({shots.length} з {FREESTYLE_SCREENSHOTS})
      </legend>
      <ul className="flex flex-col gap-1">
        {shots.map((shot) => (
          <li
            key={shot.id}
            className="flex items-center justify-between gap-2 rounded-[10px] bg-sunk px-3 py-1"
          >
            <span className="min-w-0 truncate text-sm">{shot.name}</span>
            <Button
              variant="ghost"
              type="button"
              className="h-11 shrink-0"
              aria-label={`Прибрати ${shot.name}`}
              onClick={() => {
                onChange(shots.filter(({ id }) => id !== shot.id));
              }}
            >
              ✕
            </Button>
          </li>
        ))}
      </ul>
      {shots.length < FREESTYLE_SCREENSHOTS && (
        <>
          <label
            htmlFor={fileId}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border border-dashed border-border-strong text-sm text-foreground hover:bg-sunk"
          >
            {upload.isPending ? 'Завантажуємо…' : 'Додати скриншот'}
          </label>
          <input
            id={fileId}
            type="file"
            accept="image/*"
            aria-label="Додати скриншот"
            className="sr-only"
            disabled={upload.isPending}
            onChange={(event) => {
              add(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <p className="text-xs text-subtle">
            Claude вставить їх у кадр, наприклад на екран телефону.
          </p>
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

const PRICE_NOTE =
  'Кожне звернення до Claude (нове відео, «Попросити Claude», автовиправлення) коштує ≈ $0,1–0,5 і йде в ліміт місяця. Рендер безкоштовний.';

function NewFreestyle({
  api,
  onItem,
}: {
  api: FreestylePageApi;
  onItem: (item: FreestyleItem) => void;
}) {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [seconds, setSeconds] = useState(10);
  const [size, setSize] = useState<Size>('9:16');
  const [shots, setShots] = useState<Shot[]>([]);
  const [endCard, setEndCard] = useState(true);
  const create = useMutation({
    mutationFn: () =>
      api.createFreestyle({
        prompt: prompt.trim(),
        seconds,
        size,
        screenshots: shots.map(({ id }) => id),
        endCard,
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: SPEND_KEY });
      if (result.kind === 'ready') onItem(result.item);
    },
  });
  const problem =
    create.data !== undefined && create.data.kind !== 'ready' ? create.data.message : null;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate();
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        Що на відео
        <textarea
          className={fieldClass}
          rows={4}
          maxLength={2000}
          placeholder="Людина йде вулицею, дістає телефон, на екрані SLOVO"
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
          }}
        />
      </label>
      <Slider
        label="Довжина"
        value={seconds}
        min={FREESTYLE_MIN_SECONDS}
        max={FREESTYLE_MAX_SECONDS}
        step={1}
        shown={`${String(seconds)} с`}
        onChange={setSeconds}
      />
      <Choices
        legend="Розмір"
        name="freestyle-size"
        options={SIZES}
        value={size}
        label={(option) => option}
        onChange={setSize}
        columns="grid-cols-4"
      />
      <Screenshots api={api} shots={shots} onChange={setShots} />
      <Toggle label="Логотип SLOVO в кінці" on={endCard} onChange={setEndCard}>
        <p className="text-sm text-muted-foreground">
          Останні {FREESTYLE_END_CARD_SECONDS} с відео — наша картка з логотипом.
        </p>
      </Toggle>
      <p className="text-sm text-muted-foreground">{PRICE_NOTE}</p>
      {create.isPending && <Writing text="Claude малює відео… це до 2 хвилин." />}
      {problem !== null && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {create.isError && (
        <p role="alert" className={alertClass}>
          Сервер не відповів. Спробуй ще раз.
        </p>
      )}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] -mx-4 bg-background/90 px-4 py-3 backdrop-blur">
        <Button
          type="submit"
          className="h-12 w-full text-base"
          disabled={prompt.trim() === '' || create.isPending}
        >
          Намалювати відео
        </Button>
      </div>
    </form>
  );
}

function BrowserFallback({
  api,
  render,
  video,
  recorder,
  reason,
}: {
  api: FreestyleApi;
  render: FreestyleRender;
  video: FreestyleVideo;
  recorder: FreestyleRecorder;
  reason: string;
}) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const record = useMutation({
    mutationFn: async () =>
      api.uploadFreestyleVideo(render.id, await recorder.render(video, setProgress)),
    onSuccess: (done) => {
      queryClient.setQueryData(renderKey(done.id), done);
    },
  });
  if (record.isPending) {
    return (
      <div className="flex flex-col gap-2">
        <p>Записуємо в браузері: {Math.round(progress * 100)} %</p>
        <progress value={progress} max={1} className="w-full" />
        <p className="text-sm text-muted-foreground">Не закривай сторінку, поки йде запис.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p>{reason}</p>
      {record.error !== null && (
        <p role="alert" className="text-destructive">
          {record.error instanceof NoRecorderError
            ? 'Цей браузер не вміє записувати відео. Відкрий студію в Safari або Chrome.'
            : `Не вдалося зробити відео в браузері: ${record.error.message}`}
        </p>
      )}
      <Button
        variant="secondary"
        className="h-12 w-full text-base"
        onClick={() => {
          record.mutate();
        }}
      >
        Зробити в браузері
      </Button>
    </div>
  );
}

function RenderStatus({
  api,
  render,
  late,
  video,
  recorder,
}: {
  api: FreestyleApi;
  render: FreestyleRender;
  late: boolean;
  video: FreestyleVideo;
  recorder: FreestyleRecorder;
}) {
  const fallback = (reason: string) => (
    <BrowserFallback api={api} render={render} video={video} recorder={recorder} reason={reason} />
  );
  const { state } = render;
  switch (state.status) {
    case 'queued':
    case 'rendering':
      return (
        <div className="flex flex-col gap-3">
          {state.status === 'queued' ? (
            <p>
              У черзі: місце {state.position} · {eta(state.etaSeconds)}
            </p>
          ) : (
            <>
              <p>
                Рендеримо: {Math.round(state.progress * 100)} % · {eta(state.etaSeconds)}
              </p>
              <progress value={state.progress} max={1} className="w-full" />
            </>
          )}
          {late && fallback('Сервер затримується понад 5 хв. Можна зробити відео в браузері.')}
        </div>
      );
    case 'failed':
      return fallback('Сервер не впорався. Зробимо це відео в браузері.');
    case 'done':
      return (
        <div className="flex flex-col gap-3">
          <video
            aria-label="Готове відео"
            src={state.url}
            controls
            playsInline
            className="max-h-[60vh] w-full rounded-[10px] bg-sunk"
          />
          {state.by === 'browser' && (
            <p className="self-start rounded-md bg-warn-soft px-2 py-1 text-sm text-warn">
              Зроблено в браузері
            </p>
          )}
          <a
            href={state.url}
            download
            className="inline-flex h-12 items-center justify-center rounded-[10px] bg-sunk text-base"
          >
            Завантажити
          </a>
        </div>
      );
  }
}

/** The words of a refused or failed call to Claude, or null when it wrote a module. */
const problemOf = (result: FreestyleResult | undefined) =>
  result === undefined || result.kind === 'ready' ? null : result.message;

function Rating({
  api,
  item,
  onItem,
}: {
  api: FreestyleApi;
  item: FreestyleItem;
  onItem: (item: FreestyleItem) => void;
}) {
  const [reason, setReason] = useState('');
  const rate = useMutation({
    mutationFn: (verdict: 'good' | 'bad') =>
      api.rateFreestyle(item.freestyle.id, { verdict, reason: reason.trim() }),
    onSuccess: onItem,
  });
  const { rating } = item.freestyle;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm text-muted-foreground">Оцінка</legend>
      <input
        aria-label="Чому"
        placeholder="Чому (необов’язково)"
        maxLength={600}
        className={fieldClass}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant={rating?.verdict === 'good' ? 'default' : 'secondary'}
          className="h-12 text-base"
          disabled={rate.isPending}
          onClick={() => {
            rate.mutate('good');
          }}
        >
          Вдале
        </Button>
        <Button
          variant={rating?.verdict === 'bad' ? 'default' : 'secondary'}
          className="h-12 text-base"
          disabled={rate.isPending}
          onClick={() => {
            rate.mutate('bad');
          }}
        >
          Невдале
        </Button>
      </div>
      {rating !== null && (
        <p className="text-sm text-muted-foreground">
          {rating.verdict === 'good'
            ? 'Оцінено: вдале. Такі відео стають прикладами для Claude.'
            : 'Оцінено: невдале.'}
        </p>
      )}
      {rate.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося зберегти оцінку. Спробуй ще раз.
        </p>
      )}
    </fieldset>
  );
}

function FreestyleEditor({
  api,
  item,
  onItem,
  preview: Preview,
  recorder,
  now,
  pollMs,
}: {
  api: FreestyleApi;
  item: FreestyleItem;
  onItem: (item: FreestyleItem) => void;
  preview: FreestylePreview;
  recorder: FreestyleRecorder;
  now: () => number;
  pollMs: number;
}) {
  const queryClient = useQueryClient();
  const [size, setSize] = useState<Size>(item.freestyle.request.size);
  const [note, setNote] = useState('');
  const [repairedNow, setRepairedNow] = useState(false);
  const [renderId, setRenderId] = useState<string | null>(null);
  const reported = useRef(new Set<number>());
  const { freestyle } = item;

  const afterClaude = (result: FreestyleResult) => {
    void queryClient.invalidateQueries({ queryKey: SPEND_KEY });
    if (result.kind !== 'refused' && result.item !== null) onItem(result.item);
  };
  const rewrite = useMutation({
    mutationFn: () => api.rewriteFreestyle(freestyle.id, note.trim()),
    onSuccess: (result) => {
      afterClaude(result);
      if (result.kind === 'ready') {
        setNote('');
        setRepairedNow(false);
      }
    },
  });
  const repair = useMutation({
    mutationFn: (error: string) =>
      api.repairFreestyle(freestyle.id, { version: freestyle.version, error }),
    onSuccess: (result) => {
      afterClaude(result);
      setRepairedNow(result.kind === 'ready');
    },
  });
  const onModuleError = (error: string) => {
    // One repair request per version: the server keeps the one automatic repair.
    if (reported.current.has(freestyle.version) || repair.isPending) return;
    reported.current.add(freestyle.version);
    setRepairedNow(false);
    repair.mutate(error.slice(0, 2000));
  };

  const request = useMutation({
    mutationFn: () => api.requestFreestyleRender(freestyle.id, size),
    onSuccess: (render) => {
      queryClient.setQueryData(renderKey(render.id), render);
      setRenderId(render.id);
    },
  });
  const query = useQuery({
    queryKey: renderKey(renderId ?? ''),
    queryFn: () =>
      renderId === null
        ? Promise.reject(new Error('no render yet'))
        : api.freestyleRender(renderId),
    enabled: renderId !== null,
    staleTime: pollMs,
    refetchInterval: (q) => (inProgress(q.state.data) ? pollMs : false),
  });
  const render = query.data;
  // Checked again on every poll (dataUpdatedAt changes each time).
  const late =
    render !== undefined &&
    query.dataUpdatedAt > 0 &&
    (now() - Date.parse(render.createdAt)) / 1000 > BROWSER_FALLBACK_AFTER_SECONDS;

  if (item.video === null) {
    return (
      <p role="alert" className={alertClass}>
        {freestyle.error ?? 'Claude не написав відео. Спробуй ще раз або зміни запит.'}
      </p>
    );
  }
  const video: FreestyleVideo = { ...item.video, size };
  const problem = problemOf(rewrite.data) ?? problemOf(repair.data);
  const busy = rewrite.isPending || repair.isPending;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Про що: {freestyle.request.prompt}</p>
      <Preview video={video} onError={onModuleError} />
      {repair.isPending && <Writing text="Відео не відтворилось — Claude виправляє код…" />}
      {repairedNow && !busy && (
        <p className="text-sm text-muted-foreground">Claude виправив відео автоматично.</p>
      )}
      {problem !== null && !busy && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {(rewrite.isError || repair.isError) && (
        <p role="alert" className={alertClass}>
          Сервер не відповів. Спробуй ще раз.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Це відео коштувало {usd(freestyle.costUsd)} · версія {freestyle.version}
      </p>
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        Що змінити
        <textarea
          className={fieldClass}
          rows={2}
          maxLength={1000}
          placeholder="Наприклад: небо синє, людина йде швидше"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </label>
      {rewrite.isPending && <Writing text="Claude переписує відео… це до 2 хвилин." />}
      <Button
        variant="secondary"
        className="h-12 w-full text-base"
        disabled={note.trim() === '' || busy}
        onClick={() => {
          rewrite.mutate();
        }}
      >
        Попросити Claude
      </Button>
      <Rating api={api} item={item} onItem={onItem} />
      <Choices
        legend="Розмір відео"
        name="freestyle-render-size"
        options={SIZES}
        value={size}
        label={(option) => option}
        onChange={setSize}
        columns="grid-cols-4"
      />
      {render !== undefined && (
        <RenderStatus
          key={render.id}
          api={api}
          render={render}
          late={late}
          video={{ ...item.video, size: render.size }}
          recorder={recorder}
        />
      )}
      {request.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося поставити відео в чергу. Спробуй ще раз.
        </p>
      )}
      <Button
        className="h-12 w-full text-base"
        disabled={busy || request.isPending || inProgress(render)}
        onClick={() => {
          request.mutate();
        }}
      >
        Зробити відео
      </Button>
    </div>
  );
}

/**
 * «Нове відео в довільному стилі» (#2256): a prompt becomes a 2D animated
 * video Claude draws as code; its Player runs in a sandboxed frame, a broken
 * module is repaired once, «Попросити Claude» rewrites it, and «Зробити відео»
 * renders it on the server, or in the browser when the server cannot.
 */
export function FreestylePage({
  api,
  preview,
  recorder,
  now = () => Date.now(),
  pollMs = 2000,
}: {
  api: FreestylePageApi;
  preview: FreestylePreview;
  recorder: FreestyleRecorder;
  now?: () => number;
  pollMs?: number;
}) {
  const [item, setItem] = useState<FreestyleItem | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Відео в довільному стилі</h2>
        {item !== null && (
          <Button
            variant="ghost"
            className="h-11"
            onClick={() => {
              setItem(null);
            }}
          >
            Нове відео
          </Button>
        )}
      </div>
      {item === null ? (
        <NewFreestyle api={api} onItem={setItem} />
      ) : (
        <FreestyleEditor
          key={item.freestyle.id}
          api={api}
          item={item}
          onItem={setItem}
          preview={preview}
          recorder={recorder}
          now={now}
          pollMs={pollMs}
        />
      )}
    </section>
  );
}
