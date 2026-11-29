import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  type Render,
  type Scenario,
  type Size,
  SIZES,
} from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../components/ui/button';
import { type BrowserRenderer, canvasRecorder, NoRecorderError } from './browser-render';
import type { RenderApi } from './render-api';

const renderKey = (renderId: string) => ['studio', 'render', renderId] as const;

const eta = (seconds: number) =>
  seconds < 60 ? 'ще < 1 хв' : `ще ≈ ${String(Math.ceil(seconds / 60))} хв`;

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
      <div className="flex flex-col gap-2">
        <p>Записуємо в браузері: {Math.round(progress * 100)} %</p>
        <progress value={progress} max={1} className="w-full" />
        <p className="text-sm text-muted-foreground">Не закривайте сторінку, поки йде запис.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p>{reason}</p>
      {record.error !== null && (
        <p role="alert" className="text-destructive">
          {record.error instanceof NoRecorderError
            ? 'Цей браузер не вміє записувати відео. Відкрийте студію в Safari або Chrome.'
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
    <div className="flex flex-col gap-3">
      <video
        src={render.state.url}
        controls
        playsInline
        className="max-h-[60vh] w-full rounded-[10px] bg-sunk"
      />
      {render.state.by === 'browser' && (
        <p className="self-start rounded-md bg-warn-soft px-2 py-1 text-sm text-warn">
          Зроблено в браузері
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <a
          href={render.state.url}
          download
          className="inline-flex h-12 items-center justify-center rounded-[10px] bg-sunk text-base"
        >
          Завантажити
        </a>
        <Button
          variant="secondary"
          className="h-12 text-base"
          disabled={send.isPending || send.isSuccess}
          onClick={() => {
            send.mutate();
          }}
        >
          Надіслати в групу
        </Button>
      </div>
      {send.isSuccess && <p role="status">Надіслано в групу.</p>}
      {send.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося надіслати в групу. Спробуйте ще раз.
        </p>
      )}
      {render.state.by === 'browser' && (
        <Button variant="ghost" className="h-12 text-base" onClick={onServerRender}>
          Перезробити на сервері
        </Button>
      )}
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
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Відео</h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm text-muted-foreground">Розмір</legend>
        <div className="grid grid-cols-4 gap-2">
          {SIZES.map((option) => (
            <label
              key={option}
              className="flex h-12 cursor-pointer items-center justify-center rounded-[10px] bg-sunk text-base has-checked:bg-primary has-checked:text-primary-foreground"
            >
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
              {option}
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
      <Button
        className="h-12 w-full text-base"
        disabled={busy}
        onClick={() => {
          request.mutate(size);
        }}
      >
        Зробити відео
      </Button>
    </section>
  );
}
