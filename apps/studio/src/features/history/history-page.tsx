import type {
  HistoryItem,
  HistoryPage as Page,
  IdeaGeneration,
  Rating,
} from '@slovo/contracts/studio';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useDeferredValue, useId, useState } from 'react';

import {
  BigButton,
  inputClass,
  RuporBadge,
  Screen,
  SectionLabel,
  SoftButton,
} from '../../components/kit';
import { cn } from '../../lib/utils';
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
    <section aria-label="Оцінка" className="flex flex-col gap-3">
      <SectionLabel>Оцінка</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <SoftButton
          aria-pressed={verdict === 'good'}
          className="h-12 bg-surface aria-pressed:bg-ok-soft aria-pressed:text-ok"
          onClick={() => {
            pick('good');
          }}
        >
          Вдале
        </SoftButton>
        <SoftButton
          aria-pressed={verdict === 'bad'}
          className="h-12 bg-surface aria-pressed:bg-destructive-soft aria-pressed:text-destructive"
          onClick={() => {
            pick('bad');
          }}
        >
          Невдале
        </SoftButton>
      </div>
      <label htmlFor={`${id}-reason`} className="text-sm font-semibold text-muted-foreground">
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
        className={cn(inputClass, 'py-3')}
      />
      {save.isSuccess && <p role="status">Оцінку збережено.</p>}
      {save.isError && (
        <p role="alert" className="text-destructive">
          Не вдалося зберегти оцінку. Спробуйте ще раз.
        </p>
      )}
      <SoftButton
        className="h-12 w-full bg-surface"
        disabled={verdict === null || save.isPending}
        onClick={() => {
          if (verdict !== null) save.mutate({ verdict, reason: reason.trim() });
        }}
      >
        Зберегти оцінку
      </SoftButton>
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
  const scenario = generation.kind === 'word' ? generation.scenarios[scenarioIndex] : undefined;
  const renders = item.renders.filter((render) => render.scenario === scenarioIndex);
  const latest = renders.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (scenario === undefined) return null;
  return (
    <Screen
      title={scenario.title}
      sub={`${subjectOf(item)} · ${day(generation.createdAt)}`}
      onBack={onBack}
    >
      <div className="flex flex-col gap-6">
        <ol className="flex flex-col gap-2">
          {scenario.scenes.map((scene, i) => (
            <li
              key={i}
              className="grid grid-cols-[28px_1fr] gap-2 rounded-[18px] bg-surface px-4 py-3"
            >
              <span className="pt-0.5 font-mono text-xs font-semibold text-primary">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="min-w-0">
                <span className="block break-words">{scene.text}</span>
                {scene.sub !== '' && (
                  <span className="block text-sm break-words text-muted-foreground">
                    {scene.sub}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        {scenario.caption !== '' && (
          <p className="rounded-[14px] bg-sunk p-3 text-sm break-words whitespace-pre-line">
            {scenario.caption}
          </p>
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
    </Screen>
  );
}

/**
 * «Історія»: every Generation, its Scenarios and Renders, newest first; one
 * shared history. A tile of an idea Generation opens its Readings.
 */
export function HistoryPage({
  api,
  browserRenderer,
  now,
  pollMs,
  onCreate,
  onOpenIdea,
}: {
  api: HistoryPageApi;
  onCreate?: () => void;
  onOpenIdea?: (generation: IdeaGeneration) => void;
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
  const empty = pages.isSuccess && items.length === 0;
  return (
    <Screen title="Історія">
      {empty && q === '' ? (
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <RuporBadge mood="sleeps" size={150} />
          <h2 className="font-display text-xl font-semibold">Тут поки тихо</h2>
          <p className="max-w-[260px] text-[15px] text-muted-foreground">
            Готові відео з’являться тут — з пошуком.
          </p>
          {onCreate !== undefined && (
            <BigButton className="mt-2 w-auto px-6" onClick={onCreate}>
              Створити перше відео
            </BigButton>
          )}
        </div>
      ) : (
        <section className="flex flex-col gap-3">
          <input
            type="search"
            aria-label="Пошук за словом"
            placeholder="Пошук за словом"
            value={search}
            maxLength={60}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            className={cn(inputClass, 'h-[52px]')}
          />
          {pages.isError && (
            <p role="alert" className="text-destructive">
              Не вдалося відкрити історію. Оновіть сторінку.
            </p>
          )}
          {empty && (
            <p className="py-8 text-center text-[15px] text-muted-foreground">
              Нічого не знайдено.
            </p>
          )}
          {items.length > 0 && (
            <ul aria-label="Історія" className="flex flex-col gap-5">
              {items.map((item) => (
                <li key={item.generation.id} className="flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="min-w-0 font-display text-base font-semibold break-words">
                      {subjectOf(item)}
                    </h3>
                    <span className="flex-none font-mono text-xs text-subtle">
                      {day(item.generation.createdAt)} · відео: {item.renders.length}
                    </span>
                  </div>
                  {item.generation.status === 'failed' && (
                    <p className="text-sm text-destructive">Генерація не вдалася.</p>
                  )}
                  <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 xl:grid-cols-5">
                    <Tiles
                      item={item}
                      onScenario={(scenario) => {
                        setOpen({ item, scenario });
                      }}
                      onIdea={onOpenIdea}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pages.hasNextPage && (
            <SoftButton
              className="h-12 bg-surface"
              disabled={pages.isFetchingNextPage}
              onClick={() => {
                void pages.fetchNextPage();
              }}
            >
              Показати старіші
            </SoftButton>
          )}
        </section>
      )}
    </Screen>
  );
}

const TILE_TONES = [
  'bg-[color-mix(in_oklch,var(--primary)_55%,var(--sunk))]',
  'bg-[color-mix(in_oklch,var(--info)_45%,var(--sunk))]',
  'bg-[color-mix(in_oklch,var(--warn)_45%,var(--sunk))]',
] as const;

const VERDICT = {
  good: { label: 'Вдале', dot: 'bg-ok' },
  bad: { label: 'Невдале', dot: 'bg-destructive' },
} as const;

/** The tiles of one Generation: its Scenarios, or the Readings of an idea. */
function Tiles({
  item,
  onScenario,
  onIdea,
}: {
  item: HistoryItem;
  onScenario: (index: number) => void;
  onIdea: ((generation: IdeaGeneration) => void) | undefined;
}) {
  const { generation } = item;
  if (generation.kind === 'idea') {
    return generation.readings.map((reading, index) => (
      <ScenarioTile
        key={index}
        title={reading.title}
        index={index}
        foot={{ kind: 'note', text: `${String(reading.seconds)} с` }}
        onOpen={() => {
          onIdea?.(generation);
        }}
      />
    ));
  }
  return generation.scenarios.map((scenario, index) => (
    <ScenarioTile
      key={index}
      title={scenario.title}
      index={index}
      foot={{ kind: 'rating', rating: item.ratings[index] ?? null }}
      onOpen={() => {
        onScenario(index);
      }}
    />
  ));
}

/** What a tile says under its picture: a Scenario's verdict, or a Reading's length. */
type TileFoot = { kind: 'rating'; rating: Rating | null } | { kind: 'note'; text: string };

/** One Scenario or Reading of the history: a tile with its title and what is under it. */
function ScenarioTile({
  title,
  index,
  foot,
  onOpen,
}: {
  title: string;
  index: number;
  foot: TileFoot;
  onOpen: () => void;
}) {
  const verdict =
    foot.kind === 'rating' && foot.rating !== null ? VERDICT[foot.rating.verdict] : null;
  return (
    <button
      type="button"
      aria-label={title}
      onClick={onOpen}
      className="flex min-w-0 flex-col gap-1.5 text-left"
    >
      <span
        className={cn(
          'grid aspect-[4/5] w-full place-items-center overflow-hidden rounded-2xl p-2.5',
          TILE_TONES[index % TILE_TONES.length],
        )}
      >
        <span className="text-center font-display text-[15px] font-semibold [overflow-wrap:anywhere] text-white [text-shadow:0_1px_6px_rgb(0_0_0/.5)]">
          {title}
        </span>
      </span>
      <span className="flex items-center gap-1.5 px-0.5 text-[13px] text-muted-foreground">
        {foot.kind === 'note' ? (
          foot.text
        ) : (
          <>
            <span className={cn('size-2 rounded-full', verdict?.dot ?? 'bg-border-strong')} />
            {verdict?.label ?? 'Без оцінки'}
          </>
        )}
      </span>
    </button>
  );
}
