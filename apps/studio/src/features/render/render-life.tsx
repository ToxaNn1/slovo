import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  type GroupPostState,
  type RenderState,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';
import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { SoftButton } from '../../components/kit';
import { cn } from '../../lib/utils';
import { NoRecorderError } from './canvas-recording';

/**
 * The life of a Render in the Studio, from «Зробити відео» to the file,
 * posted or not: the request, the poll and when it stops, the lateness rule,
 * the browser fallback and its upload, the group post and its resend. A page
 * supplies only how to request, read and record its piece.
 */

/** What every Render the Studio follows has (free-style, overlay). */
export interface RenderLike {
  id: string;
  createdAt: string;
  state: RenderState;
}

/** Makes the Render's video in the browser, telling its progress from 0 to 1. */
export type RecordInBrowser<R> = (
  render: R,
  onProgress: (progress: number) => void,
) => Promise<Blob>;

/** A page's calls for its Render, under `key` in the query cache. */
export interface RenderCalls<R extends RenderLike> {
  /** Names the Render's cache entries, e.g. `freestyle-render`. */
  key: string;
  read: (renderId: string) => Promise<R>;
  /** Uploads the browser's video; the Render is then done «by browser». */
  upload: (renderId: string, video: Blob) => Promise<R>;
  /** «Надіслати ще раз»: rejects when the post failed or no group is set. */
  sendToGroup: (renderId: string) => Promise<void>;
}

/** The Render a page follows, as `useRender` gives it. */
export interface RenderLife<R extends RenderLike> {
  /** The Render as it stands now, once one was asked for. */
  render: R | undefined;
  /** A Render was asked for and not forgotten. */
  requested: boolean;
  /** A request is on its way or the Render is queued or rendering. */
  busy: boolean;
  /** Asks for a Render with the page's own call and follows it. */
  request: (call: () => Promise<R>) => void;
  /** Stops following the Render, e.g. when the page's piece changed. */
  forget: () => void;
  /** For RenderStatus only. */
  status: {
    calls: RenderCalls<R>;
    queryKey: QueryKey;
    late: boolean;
    requestFailed: boolean;
  };
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

/**
 * «Надіслати ще раз» over HTTP: `POST /api/renders/:id/group` serves every
 * Render (Scenario, overlay, free-style); it rejects when the post failed.
 */
export async function postToGroup(fetcher: typeof fetch, renderId: string): Promise<void> {
  const path = `/api/renders/${encodeURIComponent(renderId)}/group`;
  const response = await fetcher(path, { ...write, method: 'POST' });
  if (!response.ok) throw new Error(`POST ${path}: ${String(response.status)}`);
}

const inProgress = (state: RenderState | undefined) =>
  state?.status === 'queued' || state?.status === 'rendering';

/** A done Render whose group post is still on its way: it is followed until it settles. */
const groupPending = (state: RenderState | undefined) =>
  state?.status === 'done' && state.group === 'pending';

const eta = (seconds: number) =>
  seconds < 60 ? 'ще < 1 хв' : `ще ≈ ${String(Math.ceil(seconds / 60))} хв`;

/**
 * Follows a page's Render: polls it every `pollMs` while it is queued,
 * rendering or its group post is on its way, and calls it late once the
 * owner has waited BROWSER_FALLBACK_AFTER_SECONDS since the request by `now`,
 * queued or rendering (the server's own limit counts from the start).
 */
export function useRender<R extends RenderLike>({
  now,
  pollMs,
  ...calls
}: RenderCalls<R> & { now: () => number; pollMs: number }): RenderLife<R> {
  const queryClient = useQueryClient();
  const [renderId, setRenderId] = useState<string | null>(null);
  const keyOf = (id: string) => ['studio', calls.key, id] as const;
  const request = useMutation({
    mutationFn: (call: () => Promise<R>) => call(),
    onSuccess: (render) => {
      queryClient.setQueryData(keyOf(render.id), render);
      setRenderId(render.id);
    },
  });
  const query = useQuery({
    queryKey: keyOf(renderId ?? ''),
    queryFn: () =>
      renderId === null ? Promise.reject(new Error('no render yet')) : calls.read(renderId),
    enabled: renderId !== null,
    staleTime: pollMs,
    refetchInterval: (q) =>
      inProgress(q.state.data?.state) || groupPending(q.state.data?.state) ? pollMs : false,
  });
  const render = query.data;
  // The owner's wait, from the request; checked again on every poll
  // (dataUpdatedAt changes each time).
  const late =
    render !== undefined &&
    query.dataUpdatedAt > 0 &&
    (now() - Date.parse(render.createdAt)) / 1000 > BROWSER_FALLBACK_AFTER_SECONDS;
  return {
    render,
    requested: renderId !== null,
    busy: request.isPending || inProgress(render?.state),
    request: (call) => {
      request.mutate(call);
    },
    forget: () => {
      setRenderId(null);
    },
    status: {
      calls,
      queryKey: keyOf(renderId ?? ''),
      late,
      requestFailed: request.isError,
    },
  };
}

/** A bar of progress from 0 to 1. */
function Progress({ value }: { value: number }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className="h-1.5 w-full overflow-hidden rounded-full bg-sunk"
    >
      <div
        className="h-full bg-info transition-[width]"
        style={{ width: `${String(value * 100)}%` }}
      />
    </div>
  );
}

function BrowserFallback<R extends RenderLike>({
  render,
  calls,
  queryKey,
  record,
  reason,
}: {
  render: R;
  calls: RenderCalls<R>;
  queryKey: QueryKey;
  record: RecordInBrowser<R>;
  reason: string;
}) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const made = useMutation({
    mutationFn: async () => calls.upload(render.id, await record(render, setProgress)),
    onSuccess: (done) => {
      queryClient.setQueryData(queryKey, done);
    },
  });
  if (made.isPending) {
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
      {made.error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {made.error instanceof NoRecorderError
            ? 'Цей браузер не вміє записувати відео. Відкрий студію в Safari або Chrome.'
            : `Не вдалося зробити відео в браузері: ${made.error.message}`}
        </p>
      )}
      <SoftButton
        type="button"
        className="h-12 w-full"
        onClick={() => {
          made.mutate();
        }}
      >
        Зробити в браузері
      </SoftButton>
    </div>
  );
}

/**
 * The Telegram group post of a done Render: «Надіслано в Telegram-групу»
 * once sent, «Надіслати ще раз» when it failed, nothing while it is on its
 * way or when no group is set. A resend refetches the Render under `queryKey`.
 */
function GroupPost({
  group,
  send,
  queryKey,
}: {
  group: GroupPostState;
  send: () => Promise<void>;
  queryKey: QueryKey;
}) {
  const queryClient = useQueryClient();
  const resend = useMutation({
    mutationFn: send,
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
  if (resend.isSuccess || group === 'sent') {
    return (
      <p
        role="status"
        className="flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-surface px-3.5 text-[15px]"
      >
        <span className="size-2.5 flex-none rounded-full bg-ok" />
        Надіслано в Telegram-групу
      </p>
    );
  }
  if (group !== 'failed') return null;
  return (
    <>
      <button
        type="button"
        className={cn(
          'flex min-h-12 w-full items-center justify-center rounded-[14px] bg-surface px-4 text-base font-medium disabled:opacity-50',
          'h-12 rounded-xl bg-sunk text-[15px]',
        )}
        disabled={resend.isPending}
        onClick={() => {
          resend.mutate();
        }}
      >
        {resend.isPending ? 'Надсилаємо…' : 'Надіслати ще раз'}
      </button>
      {resend.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося надіслати в групу. Спробуйте ще раз.
        </p>
      )}
    </>
  );
}

function Status<R extends RenderLike>({
  render,
  life,
  record,
}: {
  render: R;
  life: RenderLife<R>['status'];
  record: RecordInBrowser<R>;
}) {
  const fallback = (reason: string) => (
    <BrowserFallback
      render={render}
      calls={life.calls}
      queryKey={life.queryKey}
      record={record}
      reason={reason}
    />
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
          {life.late && fallback('Сервер затримується понад 5 хв. Можна зробити відео в браузері.')}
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
            send={() => life.calls.sendToGroup(render.id)}
            queryKey={life.queryKey}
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

/**
 * Where a page's Render stands: its queue place or progress, the browser
 * fallback when it failed or is late, the done video with its group post and
 * download, and a refused request. `record` makes the video in the browser.
 */
export function RenderStatus<R extends RenderLike>({
  life,
  record,
}: {
  life: RenderLife<R>;
  record: RecordInBrowser<R>;
}) {
  return (
    <>
      {life.render !== undefined && (
        <Status key={life.render.id} render={life.render} life={life.status} record={record} />
      )}
      {life.status.requestFailed && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося поставити відео в чергу. Спробуй ще раз.
        </p>
      )}
    </>
  );
}
