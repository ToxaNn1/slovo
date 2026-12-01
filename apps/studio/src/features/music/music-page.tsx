import type { MusicTrack } from '@slovo/contracts/studio';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useState } from 'react';

import { Screen } from '../../components/kit';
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
    <Screen
      title="Музика"
      bar={
        <label className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-2xl bg-primary text-[17px] font-semibold text-primary-foreground has-disabled:bg-border-strong has-disabled:text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring">
          {upload.isPending ? 'Завантажуємо…' : 'Завантажити трек'}
          <input
            type="file"
            aria-label="Завантажити трек"
            accept=".mp3,.m4a,.wav,.mp4,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,video/mp4"
            disabled={upload.isPending}
            onChange={onFile}
            className="sr-only"
          />
        </label>
      }
    >
      <div className="flex flex-col gap-3">
        {problem !== null && (
          <p role="alert" className="rounded-2xl bg-surface p-3.5 text-[15px] text-destructive">
            {problem}
          </p>
        )}
        {tracks.isError && (
          <p role="alert" className="rounded-2xl bg-surface p-3.5 text-[15px] text-destructive">
            Не вдалося відкрити бібліотеку. Оновіть сторінку.
          </p>
        )}
        {tracks.data !== undefined &&
          (tracks.data.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-12 text-center">
              <h2 className="font-display text-lg font-semibold">Бібліотека порожня</h2>
              <p className="text-[15px] text-muted-foreground">
                Завантаж перший трек — він буде доступний у кожному відео.
              </p>
            </div>
          ) : (
            <ul
              aria-label="Бібліотека музики"
              className="flex flex-col rounded-[20px] bg-surface px-3 py-1"
            >
              {tracks.data.map((track) => (
                <li
                  key={track.id}
                  className="flex min-h-16 flex-col justify-center gap-1 border-b border-border py-2 last:border-b-0"
                >
                  <span className="font-semibold break-words">{track.name}</span>
                  <span className="font-mono text-xs text-subtle">
                    {minutes(track.seconds)} · {megabytes(track.bytes)}
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </Screen>
  );
}
