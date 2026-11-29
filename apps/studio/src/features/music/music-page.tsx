import type { MusicChoice, MusicTrack } from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useId, useState } from 'react';

import { Button } from '../../components/ui/button';
import { checkMusicFile, type MusicApi } from './music-api';

const TRACKS_KEY = ['studio', 'music'] as const;

const minutes = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
};
const megabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString('uk-UA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} МБ`;

/** How long a file plays, read by the browser from its metadata. */
export function audioSeconds(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('the browser cannot read this file'));
    };
    audio.src = url;
  });
}

function useTracks(api: MusicApi) {
  return useQuery({ queryKey: TRACKS_KEY, queryFn: () => api.tracks() });
}

/** «Музика»: the shared library; upload mp3, m4a, wav or mp4 up to 20 MB. */
export function MusicLibrary({
  api,
  measure = audioSeconds,
}: {
  api: MusicApi;
  /** How long a file plays; the browser reads it by default. */
  measure?: (file: Blob) => Promise<number>;
}) {
  const queryClient = useQueryClient();
  const tracks = useTracks(api);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const check = checkMusicFile(file);
      if (check.kind === 'too-big') throw new Error('Файл завеликий: до 20 МБ.');
      if (check.kind === 'wrong-format') {
        throw new Error('Такий файл не підходить: mp3, m4a, wav або mp4.');
      }
      const seconds = await measure(file).catch(() => 0);
      return api.uploadTrack({ file, name: file.name, mime: check.mime, seconds });
    },
    onMutate: () => {
      setProblem(null);
    },
    onSuccess: (track) => {
      queryClient.setQueryData<MusicTrack[]>(TRACKS_KEY, (old = []) => [track, ...old]);
    },
    onError: (error) => {
      setProblem(error.message);
    },
  });
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) upload.mutate(file);
  };
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Музика</h2>
      {tracks.data !== undefined &&
        (tracks.data.length === 0 ? (
          <p className="text-muted-foreground">Тут ще немає музики.</p>
        ) : (
          <ul
            aria-label="Бібліотека музики"
            className="flex flex-col divide-y rounded-[10px] bg-surface"
          >
            {tracks.data.map((track) => (
              <li key={track.id} className="flex flex-col gap-1 px-4 py-3">
                <span className="break-words">{track.name}</span>
                <span className="text-sm text-muted-foreground">
                  {minutes(track.seconds)} · {megabytes(track.bytes)}
                </span>
              </li>
            ))}
          </ul>
        ))}
      {tracks.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося відкрити бібліотеку. Оновіть сторінку.
        </p>
      )}
      {problem !== null && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      <label className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-[10px] bg-primary text-base text-primary-foreground has-disabled:opacity-50">
        {upload.isPending ? 'Завантажуємо…' : 'Завантажити музику'}
        <input
          type="file"
          aria-label="Завантажити музику"
          accept=".mp3,.m4a,.wav,.mp4,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,video/mp4"
          disabled={upload.isPending}
          onChange={onFile}
          className="sr-only"
        />
      </label>
    </section>
  );
}

const field = 'h-12 rounded-[10px] border bg-surface px-3 text-base';

/** The music under one Scenario: a track of the library, trimmed from–to, with its volume. */
export function MusicPicker({
  api,
  generationId,
  scenarioIndex,
  value,
}: {
  api: MusicApi;
  generationId: string;
  scenarioIndex: number;
  /** The Scenario's music now. */
  value: MusicChoice | null;
}) {
  const id = useId();
  const tracks = useTracks(api);
  const [trackId, setTrackId] = useState(value?.trackId ?? '');
  const [from, setFrom] = useState(String(value?.from ?? 0));
  const [to, setTo] = useState(String(value?.to ?? 30));
  const [volume, setVolume] = useState(Math.round((value?.volume ?? 0.6) * 100));
  const save = useMutation({
    mutationFn: (music: MusicChoice | null) => api.chooseMusic(generationId, scenarioIndex, music),
  });
  const track = tracks.data?.find((item) => item.id === trackId);
  const start = Number(from);
  const end = Number(to);
  const problem =
    track === undefined
      ? null
      : !Number.isFinite(start) || !Number.isFinite(end) || start < 0
        ? 'Вкажіть секунди числами.'
        : end <= start
          ? '«До» має бути пізніше за «Від».'
          : track.seconds > 0 && end > track.seconds
            ? `Трек довгий лише ${String(Math.round(track.seconds))} с.`
            : null;
  const onSave = () => {
    save.mutate(
      track === undefined
        ? null
        : { trackId: track.id, from: start, to: end, volume: volume / 100 },
    );
  };
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">Музика у відео</h3>
      <label htmlFor={`${id}-track`} className="text-sm text-muted-foreground">
        Трек
      </label>
      <select
        id={`${id}-track`}
        value={trackId}
        onChange={(event) => {
          setTrackId(event.target.value);
          save.reset();
        }}
        className={field}
      >
        <option value="">Без музики</option>
        {tracks.data?.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      {track !== undefined && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Від, с
              <input
                inputMode="decimal"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  save.reset();
                }}
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              До, с
              <input
                inputMode="decimal"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  save.reset();
                }}
                className={field}
              />
            </label>
          </div>
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span id={`${id}-volume`}>Гучність</span>
            <span className="flex items-center gap-3">
              <input
                type="range"
                aria-labelledby={`${id}-volume`}
                min={0}
                max={100}
                step={5}
                value={volume}
                onChange={(event) => {
                  setVolume(Number(event.target.value));
                  save.reset();
                }}
                className="h-12 flex-1 accent-primary"
              />
              <span className="w-12 text-right text-base text-foreground">{volume} %</span>
            </span>
          </div>
          {problem !== null && (
            <p role="alert" className="text-destructive">
              {problem}
            </p>
          )}
        </>
      )}
      {save.isSuccess && <p role="status">Музику збережено.</p>}
      {save.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося зберегти музику. Спробуйте ще раз.
        </p>
      )}
      <Button
        variant="secondary"
        className="h-12 w-full text-base"
        disabled={problem !== null || save.isPending}
        onClick={onSave}
      >
        Зберегти музику
      </Button>
    </section>
  );
}
