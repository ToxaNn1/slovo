import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  CORNERS,
  type Corner,
  DEFAULT_OVERLAY,
  MASCOT_MOODS,
  type MascotMood,
  type Overlay,
  type OverlayRender,
  OverlaySchema,
  type Placement,
  type Size,
  SIZES,
  SOURCE_BYTES,
  SOURCE_MAX_SECONDS,
  SOURCE_MIMES,
  type Source,
  type SourceMime,
} from '@slovo/contracts/studio';
import type { OverlayCompositionProps } from '@slovo/studio-scenes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type ComponentType, type ReactNode, useState } from 'react';

import { Button } from '../../components/ui/button';
import { fieldClass } from '../generation/new-generation';
import { NoRecorderError } from '../render/browser-render';
import { MOOD_NAMES } from '../scenarios/scenarios-page';
import type { OverlayApi } from './overlay-api';

/** What the browser read of a picked video: where it plays from, its length and frame. */
export interface OpenedVideo {
  url: string;
  seconds: number;
  width: number;
  height: number;
}

/** Opens a picked file as a playable video and reads its length and frame. */
export type VideoOpener = (file: File) => Promise<OpenedVideo>;

/** The overlay's moving preview: the studio-scenes composition on Remotion's player. */
export type OverlayPreview = ComponentType<OverlayCompositionProps>;

/** Makes the overlay's video in the browser: the fallback when the server cannot. */
export interface OverlayRecorder {
  render(input: OverlayCompositionProps, onProgress: (progress: number) => void): Promise<Blob>;
}

/** The browser reads a video's length and frame from its metadata. */
export const browserVideo: VideoOpener = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => {
      resolve({
        url,
        seconds: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('the video cannot be read'));
    };
    video.src = url;
  });

const EXTENSIONS: Readonly<Record<string, SourceMime>> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

type Check = { ok: true; mime: SourceMime } | { ok: false; problem: string };

/** The type and size a source may have, checked before anything is read or sent. */
function checkFile(file: File): Check {
  const known = SOURCE_MIMES.find((mime) => mime === file.type);
  const mime = known ?? EXTENSIONS[file.name.split('.').at(-1)?.toLowerCase() ?? ''];
  if (mime === undefined) return { ok: false, problem: 'Такий файл не підходить: mp4 або mov.' };
  if (file.size > SOURCE_BYTES) return { ok: false, problem: 'Файл завеликий: до 200 МБ.' };
  return { ok: true, mime };
}

class Refusal extends Error {}

const renderKey = (renderId: string) => ['studio', 'overlay-render', renderId] as const;

const eta = (seconds: number) =>
  seconds < 60 ? 'ще < 1 хв' : `ще ≈ ${String(Math.ceil(seconds / 60))} хв`;

const inProgress = (render: OverlayRender | undefined) =>
  render?.state.status === 'queued' || render?.state.status === 'rendering';

const CORNER_NAMES: Record<Corner, string> = {
  'top-left': 'Зверху ліворуч',
  'top-right': 'Зверху праворуч',
  'bottom-left': 'Знизу ліворуч',
  'bottom-right': 'Знизу праворуч',
};

const MOODS = MASCOT_MOODS.filter((mood): mood is Exclude<MascotMood, ''> => mood !== '');

const choice =
  'flex h-12 cursor-pointer items-center justify-center rounded-[10px] bg-sunk px-2 text-center text-sm has-checked:bg-primary has-checked:text-primary-foreground';

export function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  label,
  onChange,
  columns,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  value: T;
  label: (option: T) => string;
  onChange: (option: T) => void;
  columns: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm text-muted-foreground">{legend}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {options.map((option) => (
          <label key={option} className={choice}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => {
                onChange(option);
              }}
              className="sr-only"
            />
            {label(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
      <span className="flex justify-between">
        {label} <span className="text-foreground">{shown}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        className="accent-primary"
      />
    </label>
  );
}

export function Toggle({
  label,
  on,
  onChange,
  children,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-[10px] border border-border p-3">
      <label className="flex items-center gap-3 text-base">
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
          className="size-5 accent-primary"
        />
        {label}
      </label>
      {on && children}
    </fieldset>
  );
}

const percent = (share: number) => `${String(Math.round(share * 100))} %`;

/** The logo's place: one of four corners, or a free point by two sliders. */
function PlaceControl({
  place,
  onChange,
}: {
  place: Placement;
  onChange: (place: Placement) => void;
}) {
  const options = [...CORNERS, 'free'] as const;
  const current = place.kind === 'free' ? 'free' : place.corner;
  return (
    <>
      <Choices
        legend="Де логотип"
        name="logo-place"
        options={options}
        value={current}
        label={(option) => (option === 'free' ? 'Вільно' : CORNER_NAMES[option])}
        onChange={(option) => {
          onChange(
            option === 'free'
              ? { kind: 'free', x: 0.5, y: 0.5 }
              : { kind: 'corner', corner: option },
          );
        }}
        columns="grid-cols-2"
      />
      {place.kind === 'free' && (
        <>
          <Slider
            label="Логотип по горизонталі"
            value={place.x}
            min={0}
            max={1}
            step={0.01}
            shown={percent(place.x)}
            onChange={(x) => {
              onChange({ ...place, x });
            }}
          />
          <Slider
            label="Логотип по вертикалі"
            value={place.y}
            min={0}
            max={1}
            step={0.01}
            shown={percent(place.y)}
            onChange={(y) => {
              onChange({ ...place, y });
            }}
          />
        </>
      )}
    </>
  );
}

function OverlayControls({
  overlay,
  onChange,
}: {
  overlay: Overlay;
  onChange: (overlay: Overlay) => void;
}) {
  const { logo, sticker, text, endCard } = overlay;
  const stickerCorner = sticker?.place.kind === 'corner' ? sticker.place.corner : 'bottom-right';
  return (
    <div className="flex flex-col gap-4">
      <Choices
        legend="Як вкласти відео"
        name="overlay-fit"
        options={['crop', 'fit'] as const}
        value={overlay.fit}
        label={(fit) => (fit === 'crop' ? 'Обрізати' : 'Вписати')}
        onChange={(fit) => {
          onChange({ ...overlay, fit });
        }}
        columns="grid-cols-2"
      />
      <PlaceControl
        place={logo.place}
        onChange={(place) => {
          onChange({ ...overlay, logo: { ...logo, place } });
        }}
      />
      <Slider
        label="Розмір логотипа"
        value={logo.size}
        min={0.08}
        max={0.4}
        step={0.01}
        shown={percent(logo.size)}
        onChange={(size) => {
          onChange({ ...overlay, logo: { ...logo, size } });
        }}
      />
      <Slider
        label="Непрозорість логотипа"
        value={logo.opacity}
        min={0.2}
        max={1}
        step={0.05}
        shown={percent(logo.opacity)}
        onChange={(opacity) => {
          onChange({ ...overlay, logo: { ...logo, opacity } });
        }}
      />
      <Toggle
        label="Наліпка з Рупором"
        on={sticker !== null}
        onChange={(on) => {
          onChange({
            ...overlay,
            sticker: on
              ? { mood: 'shouts', place: { kind: 'corner', corner: 'bottom-right' } }
              : null,
          });
        }}
      >
        {sticker !== null && (
          <>
            <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              Настрій Рупора
              <select
                className={fieldClass}
                value={sticker.mood}
                onChange={(event) => {
                  const mood = MOODS.find((known) => known === event.target.value);
                  if (mood !== undefined) onChange({ ...overlay, sticker: { ...sticker, mood } });
                }}
              >
                {MOODS.map((mood) => (
                  <option key={mood} value={mood}>
                    {MOOD_NAMES[mood]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              Де Рупор
              <select
                className={fieldClass}
                value={stickerCorner}
                onChange={(event) => {
                  const corner = CORNERS.find((known) => known === event.target.value);
                  if (corner !== undefined) {
                    onChange({
                      ...overlay,
                      sticker: { ...sticker, place: { kind: 'corner', corner } },
                    });
                  }
                }}
              >
                {CORNERS.map((corner) => (
                  <option key={corner} value={corner}>
                    {CORNER_NAMES[corner]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </Toggle>
      <Toggle
        label="Напис"
        on={text !== null}
        onChange={(on) => {
          onChange({ ...overlay, text: on ? { text: '', at: 'top' } : null });
        }}
      >
        {text !== null && (
          <>
            <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              Текст напису
              <input
                className={fieldClass}
                value={text.text}
                maxLength={120}
                onChange={(event) => {
                  onChange({ ...overlay, text: { ...text, text: event.target.value } });
                }}
              />
            </label>
            <Choices
              legend="Де напис"
              name="text-at"
              options={['top', 'bottom'] as const}
              value={text.at}
              label={(at) => (at === 'top' ? 'Зверху' : 'Знизу')}
              onChange={(at) => {
                onChange({ ...overlay, text: { ...text, at } });
              }}
              columns="grid-cols-2"
            />
          </>
        )}
      </Toggle>
      <Toggle
        label="Фінальна картка"
        on={endCard !== null}
        onChange={(on) => {
          onChange({ ...overlay, endCard: on ? { seconds: 3, link: '' } : null });
        }}
      >
        {endCard !== null && (
          <>
            <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              Посилання
              <input
                className={fieldClass}
                value={endCard.link}
                maxLength={80}
                placeholder="на застосунок"
                onChange={(event) => {
                  onChange({ ...overlay, endCard: { ...endCard, link: event.target.value } });
                }}
              />
            </label>
            <Slider
              label="Тривалість картки"
              value={endCard.seconds}
              min={1.5}
              max={5}
              step={0.5}
              shown={`${String(endCard.seconds).replace('.', ',')} с`}
              onChange={(seconds) => {
                onChange({ ...overlay, endCard: { ...endCard, seconds } });
              }}
            />
          </>
        )}
      </Toggle>
    </div>
  );
}

function BrowserFallback({
  api,
  render,
  input,
  recorder,
  reason,
}: {
  api: OverlayApi;
  render: OverlayRender;
  input: OverlayCompositionProps;
  recorder: OverlayRecorder;
  reason: string;
}) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const record = useMutation({
    mutationFn: async () =>
      api.uploadOverlayVideo(render.id, await recorder.render(input, setProgress)),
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

function RenderStatus({
  api,
  render,
  late,
  input,
  recorder,
}: {
  api: OverlayApi;
  render: OverlayRender;
  late: boolean;
  input: OverlayCompositionProps;
  recorder: OverlayRecorder;
}) {
  const fallback = (reason: string) => (
    <BrowserFallback api={api} render={render} input={input} recorder={recorder} reason={reason} />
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

/** The uploaded video the overlay goes over, as the page holds it. */
interface Picked {
  source: Source;
  url: string;
}

/**
 * «Наш логотип на відео» (#2255): upload any video, place the SLOVO logo and
 * extras over it on a live preview, and render it on the server, or in the
 * browser when the server fails or waits past 5 minutes.
 */
export function OverlayPage({
  api,
  openVideo = browserVideo,
  preview: Preview,
  recorder,
  now = () => Date.now(),
  pollMs = 2000,
}: {
  api: OverlayApi;
  openVideo?: VideoOpener;
  preview: OverlayPreview;
  recorder: OverlayRecorder;
  now?: () => number;
  pollMs?: number;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(DEFAULT_OVERLAY);
  const [size, setSize] = useState<Size>('9:16');
  const [renderId, setRenderId] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const check = checkFile(file);
      if (!check.ok) throw new Refusal(check.problem);
      const video = await openVideo(file).catch(() => {
        throw new Refusal('Не вдалося прочитати відео. Спробуйте інший файл.');
      });
      if (video.seconds > SOURCE_MAX_SECONDS) throw new Refusal('Відео задовге: до 3 хв.');
      const source = await api.uploadSource({
        file,
        mime: check.mime,
        facts: {
          name: file.name.slice(0, 200),
          seconds: video.seconds,
          width: Math.round(video.width),
          height: Math.round(video.height),
        },
      });
      return { source, url: video.url };
    },
    onSuccess: (next) => {
      setPicked(next);
      setRenderId(null);
    },
  });
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) upload.mutate(file);
  };

  const request = useMutation({
    mutationFn: (sourceId: string) => api.requestOverlayRender({ sourceId, overlay, size }),
    onSuccess: (render) => {
      queryClient.setQueryData(renderKey(render.id), render);
      setRenderId(render.id);
    },
  });
  const query = useQuery({
    queryKey: renderKey(renderId ?? ''),
    queryFn: () =>
      renderId === null ? Promise.reject(new Error('no render yet')) : api.overlayRender(renderId),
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

  const valid = OverlaySchema.safeParse(overlay).success;
  const busy = request.isPending || inProgress(render);
  const input: OverlayCompositionProps | null =
    picked === null
      ? null
      : {
          sourceUrl: picked.url,
          source: {
            seconds: picked.source.seconds,
            width: picked.source.width,
            height: picked.source.height,
          },
          overlay,
          size,
        };
  const problem =
    upload.error instanceof Refusal
      ? upload.error.message
      : upload.error === null
        ? null
        : 'Не вдалося завантажити відео. Спробуйте ще раз.';

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Наш логотип на відео</h2>
      <label className="flex h-12 cursor-pointer items-center justify-center rounded-[10px] border border-dashed border-border bg-surface text-base">
        {upload.isPending
          ? 'Завантажуємо…'
          : picked === null
            ? 'Вибрати відео (mp4, mov)'
            : `${picked.source.name} · змінити`}
        <input
          type="file"
          accept="video/mp4,video/quicktime,.mp4,.mov"
          aria-label="Завантажити відео"
          disabled={upload.isPending}
          onChange={onFile}
          className="sr-only"
        />
      </label>
      {problem !== null && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {picked !== null && input !== null && (
        <>
          <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[10px] bg-sunk">
            <Preview {...input} />
          </div>
          <Choices
            legend="Розмір"
            name="overlay-size"
            options={SIZES}
            value={size}
            label={(option) => option}
            onChange={setSize}
            columns="grid-cols-4"
          />
          <OverlayControls overlay={overlay} onChange={setOverlay} />
          {render !== undefined && (
            <RenderStatus
              key={render.id}
              api={api}
              render={render}
              late={late}
              input={input}
              recorder={recorder}
            />
          )}
          {request.isError && (
            <p role="alert" className="text-destructive">
              Не вдалося поставити відео в чергу. Спробуйте ще раз.
            </p>
          )}
          <Button
            className="h-12 w-full text-base"
            disabled={busy || !valid}
            onClick={() => {
              request.mutate(picked.source.id);
            }}
          >
            Зробити відео
          </Button>
        </>
      )}
    </section>
  );
}
