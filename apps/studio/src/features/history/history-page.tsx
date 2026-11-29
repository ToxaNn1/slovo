import type { HistoryItem, HistoryPage as Page, Rating } from '@slovo/contracts/studio';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useDeferredValue, useId, useState } from 'react';

import { Button } from '../../components/ui/button';
import { type MusicApi } from '../music/music-api';
import { MusicPicker } from '../music/music-page';
import type { BrowserRenderer } from '../render/browser-render';
import type { RenderApi } from '../render/render-api';
import { RenderPanel } from '../render/render-panel';
import { type HistoryApi, subjectOf } from './history-api';

/** What the history page talks to: history and ratings, renders, music. */
export type HistoryPageApi = HistoryApi & RenderApi & MusicApi;

const HISTORY_KEY = ['studio', 'history'] as const;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

function RatingControl({
  api,
  generationId,
  scenarioIndex,
  rating,
}: {
  api: HistoryApi;
  generationId: string;
  scenarioIndex: number;
  rating: Rating | null;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const [verdict, setVerdict] = useState(rating?.verdict ?? null);
  const [reason, setReason] = useState(rating?.reason ?? '');
  const save = useMutation({
    mutationFn: (next: Rating) => api.rate(generationId, scenarioIndex, next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: HISTORY_KEY }),
  });
  const pick = (next: Rating['verdict']) => {
    setVerdict(next);
    save.reset();
  };
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">Оцінка</h3>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          aria-pressed={verdict === 'good'}
          className="h-12 text-base aria-pressed:bg-ok-soft aria-pressed:text-ok"
          onClick={() => {
            pick('good');
          }}
        >
          Вдале
        </Button>
        <Button
          variant="secondary"
          aria-pressed={verdict === 'bad'}
          className="h-12 text-base aria-pressed:bg-destructive-soft aria-pressed:text-destructive"
          onClick={() => {
            pick('bad');
          }}
        >
          Невдале
        </Button>
      </div>
      <label htmlFor={`${id}-reason`} className="text-sm text-muted-foreground">
        Чому?
      </label>
      <textarea
        id={`${id}-reason`}
        value={reason}
        maxLength={600}
        rows={3}
        onChange={(event) => {
          setReason(event.target.value);
          save.reset();
        }}
        className="rounded-[10px] border bg-surface p-3 text-base"
      />
      {save.isSuccess && <p role="status">Оцінку збережено.</p>}
      {save.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося зберегти оцінку. Спробуйте ще раз.
        </p>
      )}
      <Button
        variant="secondary"
        className="h-12 w-full text-base"
        disabled={verdict === null || save.isPending}
        onClick={() => {
          if (verdict !== null) save.mutate({ verdict, reason: reason.trim() });
        }}
      >
        Зберегти оцінку
      </Button>
    </section>
  );
}

function ScenarioView({
  api,
  item,
  scenarioIndex,
  browserRenderer,
  now,
  pollMs,
  onBack,
}: {
  api: HistoryPageApi;
  item: HistoryItem;
  scenarioIndex: number;
  browserRenderer: BrowserRenderer | undefined;
  now: (() => number) | undefined;
  pollMs: number | undefined;
  onBack: () => void;
}) {
  const { generation } = item;
  const scenario = generation.scenarios[scenarioIndex];
  const renders = item.renders.filter((render) => render.scenario === scenarioIndex);
  const latest = renders.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (scenario === undefined) return null;
  return (
    <div className="flex flex-col gap-6">
      <Button variant="ghost" className="h-12 self-start text-base" onClick={onBack}>
        ← Історія
      </Button>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {subjectOf(item)} · {day(generation.createdAt)}
        </p>
        <h2 className="text-xl font-semibold break-words">{scenario.title}</h2>
      </header>
      <ol className="flex flex-col gap-2">
        {scenario.scenes.map((scene, i) => (
          <li key={i} className="rounded-[10px] bg-surface px-4 py-3">
            <p className="break-words">{scene.text}</p>
            {scene.sub !== '' && (
              <p className="text-sm break-words text-muted-foreground">{scene.sub}</p>
            )}
          </li>
        ))}
      </ol>
      {scenario.caption !== '' && (
        <p className="break-words whitespace-pre-line">{scenario.caption}</p>
      )}
      <RenderPanel
        api={api}
        generationId={generation.id}
        scenarioIndex={scenarioIndex}
        scenario={scenario}
        {...(latest === undefined ? {} : { initial: latest })}
        {...(browserRenderer === undefined ? {} : { browserRenderer })}
        {...(now === undefined ? {} : { now })}
        {...(pollMs === undefined ? {} : { pollMs })}
      />
      <MusicPicker
        api={api}
        generationId={generation.id}
        scenarioIndex={scenarioIndex}
        value={scenario.music}
      />
      <RatingControl
        api={api}
        generationId={generation.id}
        scenarioIndex={scenarioIndex}
        rating={item.ratings[scenarioIndex] ?? null}
      />
    </div>
  );
}

/** «Історія»: every Generation, its Scenarios and Renders, newest first; one shared history. */
export function HistoryPage({
  api,
  browserRenderer,
  now,
  pollMs,
}: {
  api: HistoryPageApi;
  browserRenderer?: BrowserRenderer;
  now?: () => number;
  pollMs?: number;
}) {
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const [open, setOpen] = useState<{ item: HistoryItem; scenario: number } | null>(null);
  const pages = useInfiniteQuery<Page, Error, InfiniteData<Page>, readonly string[], string | null>(
    {
      queryKey: [...HISTORY_KEY, q],
      queryFn: ({ pageParam }) => api.history({ q, cursor: pageParam }),
      initialPageParam: null,
      getNextPageParam: (last) => last.next,
    },
  );
  if (open !== null) {
    return (
      <ScenarioView
        api={api}
        item={open.item}
        scenarioIndex={open.scenario}
        browserRenderer={browserRenderer}
        now={now}
        pollMs={pollMs}
        onBack={() => {
          setOpen(null);
        }}
      />
    );
  }
  const items = pages.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Історія</h2>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        Пошук за словом
        <input
          type="search"
          value={search}
          maxLength={60}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
          className="h-12 rounded-[10px] border bg-surface px-3 text-base text-foreground"
        />
      </label>
      {pages.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося відкрити історію. Оновіть сторінку.
        </p>
      )}
      {pages.isSuccess && items.length === 0 && (
        <p className="text-muted-foreground">
          {q === '' ? 'Тут ще порожньо.' : 'Нічого не знайшли.'}
        </p>
      )}
      {items.length > 0 && (
        <ul aria-label="Історія" className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.generation.id}
              className="flex flex-col gap-2 rounded-[10px] bg-surface p-4"
            >
              <h3 className="text-base font-semibold break-words">{subjectOf(item)}</h3>
              <p className="text-sm text-muted-foreground">
                {day(item.generation.createdAt)} · відео: {item.renders.length}
              </p>
              {item.generation.status === 'failed' && (
                <p className="text-sm text-destructive">Генерація не вдалася.</p>
              )}
              {item.generation.scenarios.map((scenario, index) => (
                <Button
                  key={index}
                  variant="secondary"
                  className="h-12 justify-start text-left text-base"
                  onClick={() => {
                    setOpen({ item, scenario: index });
                  }}
                >
                  <span className="truncate">{scenario.title}</span>
                </Button>
              ))}
            </li>
          ))}
        </ul>
      )}
      {pages.hasNextPage && (
        <Button
          variant="ghost"
          className="h-12 text-base"
          disabled={pages.isFetchingNextPage}
          onClick={() => {
            void pages.fetchNextPage();
          }}
        >
          Показати старіші
        </Button>
      )}
    </section>
  );
}
