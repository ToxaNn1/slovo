import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  FREESTYLE_END_CARD_SECONDS,
  FREESTYLE_MAX_SECONDS,
  FREESTYLE_MIN_SECONDS,
  FREESTYLE_SCREENSHOTS,
  type FreestyleItem,
  type FreestyleRender,
  type FreestyleVideo,
  type Post,
  REFERENCE_BYTES,
  type Size,
  SIZES,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useRef, useState } from 'react';

import { BigButton, Icon, Screen, SectionLabel, SoftButton } from '../../components/kit';
import {
  ClearDraft,
  type DraftParse,
  flag,
  number,
  oneOf,
  text,
  useDraftState,
} from '../../lib/drafts';
import type { GenerationApi } from '../generation/generation-api';
import { fieldClass, Writing } from '../generation/new-generation';
import { Choices, Progress, SizeName, Slider, Toggle } from '../overlay/overlay-page';
import { NoRecorderError } from '../render/browser-render';
import { GroupPost, groupPending } from '../render/group-post';
import { SPEND_KEY } from '../spend/spend-line';
import { FREESTYLE_LIST_KEY, type FreestyleApi, type FreestyleResult } from './freestyle-api';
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

export const alertClass =
  'rounded-[18px] bg-[color-mix(in_oklch,var(--destructive)_14%,var(--surface))] px-3.5 py-3 text-sm text-destructive';

const NEW_FORM_ID = 'freestyle-new';

/** A screenshot uploaded for the module to place. */
interface Shot {
  id: string;
  name: string;
}

const isShot = (raw: unknown): raw is Shot =>
  typeof raw === 'object' &&
  raw !== null &&
  'id' in raw &&
  typeof raw.id === 'string' &&
  'name' in raw &&
  typeof raw.name === 'string';

/** The screenshots kept in a draft; one that does not read drops the list. */
const shotList: DraftParse<Shot[]> = (raw) =>
  Array.isArray(raw) && raw.every(isShot) ? raw.map(({ id, name }) => ({ id, name })) : undefined;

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
      <legend className="mb-2.5 flex w-full items-baseline justify-between text-sm font-semibold text-muted-foreground">
        Скриншоти нашого застосунку
        <span className="font-mono text-xs font-normal text-subtle">
          {shots.length}/{FREESTYLE_SCREENSHOTS}
        </span>
      </legend>
      <ul className="flex flex-col gap-2">
        {shots.map((shot) => (
          <li
            key={shot.id}
            className="flex items-center justify-between gap-2 rounded-[14px] bg-surface py-1 pr-1 pl-4"
          >
            <span className="min-w-0 truncate text-[15px]">{shot.name}</span>
            <button
              type="button"
              className="grid size-11 shrink-0 place-items-center text-xl text-muted-foreground"
              aria-label={`Прибрати ${shot.name}`}
              onClick={() => {
                onChange(shots.filter(({ id }) => id !== shot.id));
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {shots.length < FREESTYLE_SCREENSHOTS && (
        <>
          <label
            htmlFor={fileId}
            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-surface text-[15px] font-medium text-primary"
          >
            <Icon name="upload" />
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
          <p className="text-[13px] text-subtle">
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

/** The post that goes with the video: its caption and emoji, then the hashtags. */
export function PostText({ post }: { post: Post }) {
  const caption = [post.caption, ...post.emoji].filter((part) => part !== '').join(' ');
  return (
    <section aria-label="Підпис до відео" className="flex flex-col gap-1.5">
      <SectionLabel>Підпис</SectionLabel>
      <div className="flex flex-col gap-1 rounded-[14px] bg-sunk p-3 text-sm break-words">
        {caption !== '' && <p className="whitespace-pre-line">{caption}</p>}
        {post.hashtags.length > 0 && <p className="text-primary">{post.hashtags.join(' ')}</p>}
      </div>
    </section>
  );
}

const PRICE_NOTE =
  'Нове відео з історією, разом із самоперевіркою Claude, коштує ≈ $0,5–1,5; «Попросити Claude» чи автовиправлення — менше. Усе йде в ліміт місяця. Рендер безкоштовний.';

const LIST_KEY = FREESTYLE_LIST_KEY;

const STATUS: Record<FreestyleItem['freestyle']['status'], string> = {
  ready: 'Готове',
  failed: 'Не вдалося',
  generating: 'Claude пише…',
};

const madeAt = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** The videos made before, newest first: a tap opens one in the editor. */
function MadeVideos({
  api,
  onItem,
}: {
  api: Pick<FreestyleApi, 'listFreestyles'>;
  onItem: (item: FreestyleItem) => void;
}) {
  const list = useQuery({ queryKey: LIST_KEY, queryFn: () => api.listFreestyles() });
  const items = list.data ?? [];
  if (items.length === 0) return null;
  return (
    <section className="mt-8 flex flex-col gap-2">
      <SectionLabel>Мої AI-відео</SectionLabel>
      <ul aria-label="Мої AI-відео" className="flex flex-col gap-2">
        {items.map((item) => {
          const { freestyle } = item;
          return (
            <li key={freestyle.id}>
              <button
                type="button"
                disabled={freestyle.status === 'generating'}
                className="flex min-h-[52px] w-full flex-col items-start gap-0.5 rounded-[14px] bg-surface px-4 py-2.5 text-left disabled:opacity-60"
                onClick={() => {
                  onItem(item);
                }}
              >
                <span className="w-full truncate text-[15px]">{freestyle.request.prompt}</span>
                <span className="font-mono text-xs text-subtle">
                  {STATUS[freestyle.status]} · {usd(freestyle.costUsd)} ·{' '}
                  {madeAt(freestyle.createdAt)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NewFreestyle({
  api,
  onItem,
  modes,
  guide,
}: {
  api: FreestylePageApi;
  onItem: (item: FreestyleItem) => void;
  modes: ReactNode;
  guide: ReactNode;
}) {
  const queryClient = useQueryClient();
  const promptId = useId();
  const [prompt, setPrompt] = useDraftState('new', 'prompt', '', text);
  const [seconds, setSeconds] = useDraftState('new', 'seconds', 10, number);
  const [size, setSize] = useDraftState<Size>('new', 'size', '9:16', oneOf(SIZES));
  const [shots, setShots] = useDraftState<Shot[]>('new', 'shots', [], shotList);
  const [endCard, setEndCard] = useDraftState('new', 'endCard', true, flag);
  const [slovoLook, setSlovoLook] = useDraftState('new', 'slovoLook', false, flag);
  const create = useMutation({
    mutationFn: () =>
      api.createFreestyle({
        prompt: prompt.trim(),
        seconds,
        size,
        screenshots: shots.map(({ id }) => id),
        endCard,
        look: slovoLook ? 'slovo' : 'clean',
        post: null,
      }),
    // Claude is paid even when the answer fails to arrive or to read.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: SPEND_KEY }),
        queryClient.invalidateQueries({ queryKey: LIST_KEY }),
      ]),
    onSuccess: (result) => {
      if (result.kind === 'ready') onItem(result.item);
    },
  });
  const problem =
    create.data !== undefined && create.data.kind !== 'ready' ? create.data.message : null;
  return (
    <Screen
      title="Створити"
      tools={modes}
      bar={
        <BigButton
          type="submit"
          form={NEW_FORM_ID}
          disabled={prompt.trim() === '' || create.isPending}
        >
          Намалювати відео
        </BigButton>
      }
    >
      <form
        id={NEW_FORM_ID}
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <div>
          <SectionLabel note={`${String(prompt.length)}/2000`}>
            <label htmlFor={promptId}>Що на відео</label>
          </SectionLabel>
          <textarea
            id={promptId}
            className={`${fieldClass} leading-[1.45]`}
            rows={5}
            maxLength={2000}
            placeholder="Людина йде вулицею, дістає телефон, на екрані SLOVO"
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
            }}
          />
          <div className="mt-1.5 flex items-baseline justify-between gap-3">
            <p className="text-[13px] text-subtle">Claude намалює 2D-анімацію кодом.</p>
            {guide}
          </div>
        </div>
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
          label={(option) => <SizeName size={option} />}
          onChange={setSize}
          columns="grid-cols-4"
        />
        <Screenshots api={api} shots={shots} onChange={setShots} />
        <div>
          <SectionLabel>Поверх відео</SectionLabel>
          <Toggle label="Стиль SLOVO" on={slovoLook} onChange={setSlovoLook}>
            <p className="text-sm text-muted-foreground">
              Рупор і наші шрифти. Без нього — чисте полотно, лише кольори SLOVO.
            </p>
          </Toggle>
          <Toggle label="Логотип SLOVO в кінці" on={endCard} onChange={setEndCard}>
            <p className="text-sm text-muted-foreground">
              Останні {FREESTYLE_END_CARD_SECONDS} с відео — наша картка з логотипом.
            </p>
          </Toggle>
        </div>
        <div className="flex flex-col gap-1 rounded-[18px] bg-surface px-4 py-3.5">
          <p className="text-sm text-muted-foreground">Орієнтовна ціна</p>
          <p className="text-[13px] text-pretty text-subtle">{PRICE_NOTE}</p>
        </div>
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
        <ClearDraft form="new" />
      </form>
      <MadeVideos api={api} onItem={onItem} />
    </Screen>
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
      <div className="flex flex-col gap-2 rounded-[18px] bg-surface p-4">
        <p className="font-semibold">Записуємо в браузері: {Math.round(progress * 100)} %</p>
        <Progress value={progress} />
        <p className="text-sm text-muted-foreground">Не закривай сторінку, поки йде запис.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-surface p-4">
      <p className="text-[15px]">{reason}</p>
      {record.error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {record.error instanceof NoRecorderError
            ? 'Цей браузер не вміє записувати відео. Відкрий студію в Safari або Chrome.'
            : `Не вдалося зробити відео в браузері: ${record.error.message}`}
        </p>
      )}
      <SoftButton
        type="button"
        className="h-12 w-full"
        onClick={() => {
          record.mutate();
        }}
      >
        Зробити в браузері
      </SoftButton>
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
          <div className="flex flex-col gap-2 rounded-[18px] bg-surface p-4">
            {state.status === 'queued' ? (
              <p className="font-semibold">
                У черзі: місце {state.position} · {eta(state.etaSeconds)}
              </p>
            ) : (
              <>
                <p className="font-semibold">
                  Рендеримо: {Math.round(state.progress * 100)} % · {eta(state.etaSeconds)}
                </p>
                <Progress value={state.progress} />
              </>
            )}
          </div>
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
            className="max-h-[60vh] w-full rounded-[20px] bg-sunk"
          />
          {state.by === 'browser' && (
            <p className="self-start rounded-full bg-warn-soft px-3 py-1 text-sm text-warn">
              Зроблено в браузері
            </p>
          )}
          <GroupPost
            group={state.group}
            send={() => api.sendToGroup(render.id)}
            queryKey={renderKey(render.id)}
            buttonClassName="h-12 rounded-xl bg-sunk text-[15px]"
          />
          <a
            href={state.url}
            download
            className="inline-flex h-12 items-center justify-center rounded-xl bg-sunk text-[15px] font-semibold"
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
  const [reason, setReason] = useDraftState(`edit-${item.freestyle.id}`, 'ratingReason', '', text);
  const rate = useMutation({
    mutationFn: (verdict: 'good' | 'bad') =>
      api.rateFreestyle(item.freestyle.id, { verdict, reason: reason.trim() }),
    onSuccess: onItem,
  });
  const { rating } = item.freestyle;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2.5 text-sm font-semibold text-muted-foreground">Оцінка</legend>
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
        <SoftButton
          type="button"
          aria-pressed={rating?.verdict === 'good'}
          className="h-12 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          disabled={rate.isPending}
          onClick={() => {
            rate.mutate('good');
          }}
        >
          Вдале
        </SoftButton>
        <SoftButton
          type="button"
          aria-pressed={rating?.verdict === 'bad'}
          className="h-12 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          disabled={rate.isPending}
          onClick={() => {
            rate.mutate('bad');
          }}
        >
          Невдале
        </SoftButton>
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
  onNew,
}: {
  onNew: () => void;
  api: FreestyleApi;
  item: FreestyleItem;
  onItem: (item: FreestyleItem) => void;
  preview: FreestylePreview;
  recorder: FreestyleRecorder;
  now: () => number;
  pollMs: number;
}) {
  const queryClient = useQueryClient();
  const form = `edit-${item.freestyle.id}`;
  const [size, setSize] = useDraftState<Size>(
    form,
    'size',
    item.freestyle.request.size,
    oneOf(SIZES),
  );
  const [note, setNote] = useDraftState(form, 'note', '', text);
  const [repairedNow, setRepairedNow] = useState(false);
  const [renderId, setRenderId] = useState<string | null>(null);
  const reported = useRef(new Set<number>());
  const noteId = useId();
  const { freestyle } = item;

  // Claude is paid even when the answer fails to arrive or to read.
  const spent = () => queryClient.invalidateQueries({ queryKey: SPEND_KEY });
  const afterClaude = (result: FreestyleResult) => {
    if (result.kind !== 'refused' && result.item !== null) onItem(result.item);
  };
  const rewrite = useMutation({
    mutationFn: () => api.rewriteFreestyle(freestyle.id, note.trim()),
    onSettled: spent,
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
    onSettled: spent,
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
    refetchInterval: (q) =>
      inProgress(q.state.data) || groupPending(q.state.data?.state) ? pollMs : false,
  });
  const render = query.data;
  // Checked again on every poll (dataUpdatedAt changes each time).
  const late =
    render !== undefined &&
    query.dataUpdatedAt > 0 &&
    (now() - Date.parse(render.createdAt)) / 1000 > BROWSER_FALLBACK_AFTER_SECONDS;

  const screen = (bar: ReactNode, children: ReactNode) => (
    <Screen title="AI-відео" sub={freestyle.request.prompt} onBack={onNew} bar={bar}>
      <div className="flex flex-col gap-5">{children}</div>
    </Screen>
  );
  if (item.video === null) {
    return screen(
      <SoftButton type="button" className="h-[52px] w-full" onClick={onNew}>
        Нове відео
      </SoftButton>,
      <p role="alert" className={alertClass}>
        {freestyle.error ?? 'Claude не написав відео. Спробуй ще раз або зміни запит.'}
      </p>,
    );
  }
  const video: FreestyleVideo = { ...item.video, size };
  const problem = problemOf(rewrite.data) ?? problemOf(repair.data);
  const busy = rewrite.isPending || repair.isPending;

  return screen(
    <BigButton
      type="button"
      disabled={busy || request.isPending || inProgress(render)}
      onClick={() => {
        request.mutate();
      }}
    >
      Зробити відео
    </BigButton>,
    <>
      <div className="overflow-hidden rounded-[20px] bg-sunk">
        <Preview video={video} onError={onModuleError} />
      </div>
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
      {freestyle.request.post !== null && <PostText post={freestyle.request.post} />}
      <p className="font-mono text-xs text-subtle">
        Це відео коштувало {usd(freestyle.costUsd)} · версія {freestyle.version}
      </p>
      <div className="flex flex-col gap-2">
        <SectionLabel>
          <label htmlFor={noteId}>Що змінити</label>
        </SectionLabel>
        <textarea
          id={noteId}
          className={fieldClass}
          rows={2}
          maxLength={1000}
          placeholder="Наприклад: небо синє, людина йде швидше"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        {rewrite.isPending && <Writing text="Claude переписує відео… це до 2 хвилин." />}
        <SoftButton
          type="button"
          className="h-12 w-full font-semibold"
          disabled={note.trim() === '' || busy}
          onClick={() => {
            rewrite.mutate();
          }}
        >
          Попросити Claude
        </SoftButton>
        <ClearDraft form={form} />
      </div>
      <Rating api={api} item={item} onItem={onItem} />
      <Choices
        legend="Розмір відео"
        name="freestyle-render-size"
        options={SIZES}
        value={size}
        label={(option) => <SizeName size={option} />}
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
        <p role="alert" className="text-sm text-destructive">
          Не вдалося поставити відео в чергу. Спробуй ще раз.
        </p>
      )}
    </>,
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
  modes,
  guide,
  initial = null,
}: {
  modes?: ReactNode;
  /** The link to «Як писати промпт», next to the prompt. */
  guide?: ReactNode;
  /** The video to open in the editor, e.g. one just made from a Reading. */
  initial?: FreestyleItem | null;
  api: FreestylePageApi;
  preview: FreestylePreview;
  recorder: FreestyleRecorder;
  now?: () => number;
  pollMs?: number;
}) {
  const [item, setItem] = useState<FreestyleItem | null>(initial);
  return item === null ? (
    <NewFreestyle api={api} onItem={setItem} modes={modes} guide={guide} />
  ) : (
    <FreestyleEditor
      key={item.freestyle.id}
      api={api}
      item={item}
      onItem={setItem}
      onNew={() => {
        setItem(null);
      }}
      preview={preview}
      recorder={recorder}
      now={now}
      pollMs={pollMs}
    />
  );
}
