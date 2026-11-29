import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  type Render,
  type Scenario,
  type Size,
  SIZES,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { BigButton, SectionLabel } from '../../components/kit';
import { type BrowserRenderer, canvasRecorder, NoRecorderError } from './browser-render';
import type { RenderApi } from './render-api';

/** The boards' ratio outline on each size tile, 24 px on the long side. */
const SIZE_ICON: Record<Size, { width: number; height: number }> = {
  '9:16': { width: 14, height: 24 },
  '4:5': { width: 19, height: 24 },
  '1:1': { width: 22, height: 22 },
  '16:9': { width: 24, height: 14 },
};

const renderKey = (renderId: string) => ['studio', 'render', renderId] as const;

const eta = (seconds: number) =>
  seconds < 60 ? '< 1 хв' : `≈ ${String(Math.ceil(seconds / 60))} хв`;

const ahead = (position: number) =>
  position > 1 ? `перед тобою ${String(position - 1)} відео` : 'перед тобою нікого';

/** The boards' render card: a mono label, a big number, the time left and a bar. */
function Progress({
  label,
  big,
  note,
  value,
}: {
  label: string;
  big: string;
  note: string;
  value: number;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-[18px] bg-[oklch(0.17_0.08_290)] px-3 py-6 text-center text-white">
      <p className="font-mono text-[11px] font-semibold tracking-[0.08em] uppercase opacity-85">
        {label}
      </p>
      <p className="font-display text-[46px] leading-[1.05] font-semibold tracking-[-0.03em]">
        {big}
      </p>
      <p className="font-mono text-[13px] opacity-85">{note}</p>
      <div className="mt-2 h-1.5 w-[70%] overflow-hidden rounded-full bg-white/20">
        <div
          className="h-full rounded-full bg-white transition-[width] duration-500"
          style={{ width: `${String(Math.round(value * 100))}%` }}
        />
      </div>
    </div>
  );
}

const softClass =
  'flex min-h-12 w-full items-center justify-center rounded-[14px] bg-surface px-4 text-base font-medium disabled:opacity-50';

const inProgress = (render: Render | undefined) =>
  render?.state.status === 'queued' || render?.state.status === 'rendering';

interface StatusProps {
  api: RenderApi;
  render: Render;
  /** The server Render waits past the 5 minutes after which the browser may render it. */
  late: boolean;
  scenario: Scenario;
  browserRenderer: BrowserRenderer;
  onServerRender: () => void;
}

function BrowserFallback({
  api,
  render,
  scenario,
  browserRenderer,
  reason,
}: {
  api: RenderApi;
  render: Render;
  scenario: Scenario;
  browserRenderer: BrowserRenderer;
  reason: string;
}) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const record = useMutation({
    mutationFn: async () => {
      const video = await browserRenderer.render(scenario, render.size, setProgress);
      return api.uploadBrowserVideo(render.id, video);
    },
    onSuccess: (done) => {
      queryClient.setQueryData(renderKey(done.id), done);
    },
  });
  if (record.isPending) {
    return (
      <Progress
        label="рендер у браузері"
        big={`${String(Math.round(progress * 100))}%`}
        note="Не закривайте сторінку, поки йде запис."
        value={progress}
      />
    );
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-[20px] bg-surface p-4">
      <p className="text-[15px] text-muted-foreground">{reason}</p>
      {record.error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {record.error instanceof NoRecorderError
            ? 'Цей браузер не вміє записувати відео. Відкрийте студію в Safari або Chrome.'
            : `Не вдалося зробити відео в браузері: ${record.error.message}`}
        </p>
      )}
      <button
        type="button"
        className={softClass.replace('bg-surface', 'bg-sunk')}
        onClick={() => {
          record.mutate();
        }}
      >
        Зробити в браузері
      </button>
    </div>
  );
}

function Done({
  api,
  render,
  onServerRender,
}: {
  api: RenderApi;
  render: Render & { state: { status: 'done' } };
  onServerRender: () => void;
}) {
  const send = useMutation({ mutationFn: () => api.sendToGroup(render.id) });
  return (
    <div className="flex flex-col gap-3.5">
      <div className="relative overflow-hidden rounded-2xl bg-sunk">
        <video src={render.state.url} controls playsInline className="max-h-[60vh] w-full" />
        <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-lg bg-black/50 px-2 py-0.5 font-mono text-xs font-semibold text-white">
          {render.size}
        </span>
      </div>
      {render.state.by === 'browser' && (
        <div className="flex flex-col gap-2.5 rounded-[18px] bg-[color-mix(in_oklch,var(--warn)_16%,var(--surface))] p-3.5">
          <p className="text-[15px] font-semibold">Зроблено в браузері, простіша якість.</p>
          <button type="button" className={softClass} onClick={onServerRender}>
            Перерендерити на сервері
          </button>
        </div>
      )}
      {send.isSuccess ? (
        <p
          role="status"
          className="flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-surface px-3.5 text-[15px]"
        >
          <span className="size-2.5 flex-none rounded-full bg-ok" />
          Надіслано в Telegram-групу
        </p>
      ) : (
        <button
          type="button"
          className={softClass}
          disabled={send.isPending}
          onClick={() => {
            send.mutate();
          }}
        >
          {send.isPending ? 'Надсилаємо в Telegram-групу…' : 'Надіслати в Telegram-групу'}
        </button>
      )}
      {send.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося надіслати в групу. Спробуйте ще раз.
        </p>
      )}
      <a
        href={render.state.url}
        download
        className="flex h-[52px] w-full items-center justify-center rounded-2xl bg-primary text-[17px] font-semibold text-primary-foreground"
      >
        Скачати
      </a>
    </div>
  );
}

function RenderStatus({
  api,
  render,
  late,
  scenario,
  browserRenderer,
  onServerRender,
}: StatusProps) {
  const fallback = (reason: string) => (
    <BrowserFallback
      api={api}
      render={render}
      scenario={scenario}
      browserRenderer={browserRenderer}
      reason={reason}
    />
  );
  const { state } = render;
  switch (state.status) {
    case 'queued':
    case 'rendering':
      return (
        <div className="flex flex-col gap-2.5">
          {state.status === 'queued' ? (
            <Progress
              label="у черзі на сервері"
              big={`№${String(state.position)}`}
              note={`${eta(state.etaSeconds)} · ${ahead(state.position)}`}
              value={0}
            />
          ) : (
            <Progress
              label="рендер на сервері"
              big={`${String(Math.round(state.progress * 100))}%`}
              note={`залишилось ${eta(state.etaSeconds)}`}
              value={state.progress}
            />
          )}
          {late && fallback('Сервер затримується понад 5 хв. Можна зробити відео в браузері.')}
        </div>
      );
    case 'failed':
      return fallback('Сервер не впорався. Зробимо це відео в браузері.');
    case 'done':
      return <Done api={api} render={{ ...render, state }} onServerRender={onServerRender} />;
  }
}

/**
 * «Відео»: renders one Scenario of a Generation in a chosen size on the
 * server, and in the browser when the server fails or waits past 5 minutes.
 */
export function RenderPanel({
  api,
  generationId,
  scenarioIndex,
  scenario,
  initial,
  browserRenderer = canvasRecorder,
  now = () => Date.now(),
  pollMs = 2000,
}: {
  api: RenderApi;
  generationId: string;
  scenarioIndex: number;
  scenario: Scenario;
  /** The Scenario's latest Render, when it has one. */
  initial?: Render;
  browserRenderer?: BrowserRenderer;
  now?: () => number;
  pollMs?: number;
}) {
  const queryClient = useQueryClient();
  const [size, setSize] = useState<Size>(initial?.size ?? '9:16');
  const [renderId, setRenderId] = useState(initial?.id ?? null);
  const request = useMutation({
    mutationFn: (inSize: Size) =>
      api.requestRender(generationId, { scenario: scenarioIndex, size: inSize }),
    onSuccess: (render) => {
      queryClient.setQueryData(renderKey(render.id), render);
      setRenderId(render.id);
    },
  });
  const initialData = initial?.id === renderId ? initial : undefined;
  const query = useQuery({
    queryKey: renderKey(renderId ?? ''),
    queryFn: () =>
      renderId === null ? Promise.reject(new Error('no render yet')) : api.render(renderId),
    enabled: renderId !== null,
    staleTime: pollMs,
    ...(initialData === undefined ? {} : { initialData }),
    refetchInterval: (q) => (inProgress(q.state.data) ? pollMs : false),
  });
  const render = query.data;
  // Checked again on every poll (dataUpdatedAt changes each time).
  const late =
    render !== undefined &&
    query.dataUpdatedAt > 0 &&
    (now() - Date.parse(render.createdAt)) / 1000 > BROWSER_FALLBACK_AFTER_SECONDS;
  const busy = request.isPending || inProgress(render);
  return (
    <section aria-label="Відео" className="flex flex-col gap-3.5">
      <fieldset>
        <legend className="contents">
          <SectionLabel>Розмір</SectionLabel>
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {SIZES.map((option) => (
            <label
              key={option}
              className="flex h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] bg-surface text-muted-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <span aria-hidden className="flex h-6 items-center justify-center">
                <span className="rounded border-2 border-current" style={SIZE_ICON[option]} />
              </span>
              <input
                type="radio"
                name={`size-${generationId}-${String(scenarioIndex)}`}
                value={option}
                checked={size === option}
                onChange={() => {
                  setSize(option);
                }}
                className="sr-only"
              />
              <span className="font-mono text-[13px] font-semibold">{option}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {render !== undefined && (
        <RenderStatus
          key={render.id}
          api={api}
          render={render}
          late={late}
          scenario={scenario}
          browserRenderer={browserRenderer}
          onServerRender={() => {
            request.mutate(size);
          }}
        />
      )}
      {request.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося поставити відео в чергу. Спробуйте ще раз.
        </p>
      )}
      {render?.state.status === 'done' ? (
        <button
          type="button"
          className={softClass}
          disabled={busy}
          onClick={() => {
            request.mutate(size);
          }}
        >
          Зробити відео
        </button>
      ) : (
        <BigButton
          disabled={busy}
          onClick={() => {
            request.mutate(size);
          }}
        >
          Зробити відео
        </BigButton>
      )}
    </section>
  );
}
