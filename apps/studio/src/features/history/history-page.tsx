import type {
  FreestyleItem,
  HistoryItem,
  HistoryPage as Page,
  IdeaGeneration,
  Rating,
  Render,
  Size,
} from '@slovo/contracts/studio';
import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { type ReactNode, useDeferredValue, useId, useState } from 'react';

import {
  BigButton,
  inputClass,
  RuporBadge,
  Screen,
  SectionLabel,
  SoftButton,
} from '../../components/kit';
import { ClearDraft, oneOf, orNull, text, useDraftState } from '../../lib/drafts';
import { cn } from '../../lib/utils';
import { FREESTYLE_LIST_KEY, type FreestyleApi } from '../freestyle/freestyle-api';
import { ScenarioVideo } from '../scenarios/scenario-video';
import { type HistoryApi, subjectOf } from './history-api';

/** What the history page talks to: history and ratings, the free-style videos. */
export type HistoryPageApi = HistoryApi & Pick<FreestyleApi, 'scenarioVideo' | 'listFreestyles'>;

const HISTORY_KEY = ['studio', 'history'] as const;

/** A done video: where it plays from and its size. */
interface DoneVideo {
  id: string;
  url: string;
  size: Size;
}

/** The done videos among Renders, newest first. */
function doneVideos(renders: readonly (Render | FreestyleItem['renders'][number])[]): DoneVideo[] {
  return renders
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .flatMap((render) =>
      render.state.status === 'done'
        ? [{ id: render.id, url: render.state.url, size: render.size }]
        : [],
    );
}

/** The done videos of one Scenario of a Generation, newest first. */
const scenarioVideos = (item: HistoryItem, scenario: number) =>
  doneVideos(item.renders.filter((render) => render.scenario === scenario));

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
  const form = `rating-${generationId}-${String(scenarioIndex)}`;
  const [verdict, setVerdict] = useDraftState<Rating['verdict'] | null>(
    form,
    'verdict',
    rating?.verdict ?? null,
    orNull(oneOf(['good', 'bad'] as const)),
  );
  const [reason, setReason] = useDraftState(form, 'reason', rating?.reason ?? '', text);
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
      <ClearDraft form={form} className="self-center" />
    </section>
  );
}

function ScenarioView({
  api,
  item,
  scenarioIndex,
  onFreestyle,
  onBack,
}: {
  api: HistoryPageApi;
  item: HistoryItem;
  scenarioIndex: number;
  onFreestyle: (item: FreestyleItem) => void;
  onBack: () => void;
}) {
  const { generation } = item;
  const scenario = generation.kind === 'word' ? generation.scenarios[scenarioIndex] : undefined;
  if (scenario === undefined) return null;
  return (
    <Screen
      title={scenario.title}
      sub={`${subjectOf(item)} · ${day(generation.createdAt)}`}
      onBack={onBack}
    >
      <div className="flex flex-col gap-6">
        <DoneVideos videos={scenarioVideos(item, scenarioIndex)} />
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
        <ScenarioVideo
          api={api}
          generationId={generation.id}
          scenario={scenarioIndex}
          onFreestyle={onFreestyle}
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

/** Every done video of a Scenario: playable, with its size and a download. */
function DoneVideos({ videos }: { videos: DoneVideo[] }) {
  if (videos.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <SectionLabel>Готові відео</SectionLabel>
      <ul aria-label="Готові відео" className="flex flex-col gap-4">
        {videos.map((video, i) => (
          <li key={video.id} className="flex flex-col gap-2">
            <video
              aria-label={`Відео ${String(i + 1)}, ${video.size}`}
              src={video.url}
              controls
              playsInline
              preload="metadata"
              className="max-h-[60vh] w-full rounded-[20px] bg-sunk"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px] font-semibold text-muted-foreground">
                {video.size}
              </span>
              <a
                href={video.url}
                download
                className="inline-flex h-10 items-center justify-center rounded-xl bg-sunk px-4 text-[15px] font-semibold"
              >
                Завантажити
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * «Історія»: every Generation, its Scenarios and Renders, newest first; one
 * shared history. A tile of an idea Generation opens its Readings.
 */
export function HistoryPage({
  api,
  onCreate,
  onOpenIdea,
  onFreestyle,
}: {
  api: HistoryPageApi;
  onCreate?: () => void;
  onOpenIdea?: (generation: IdeaGeneration) => void;
  /** A Scenario's free-style video is made: it opens in «AI-відео». */
  onFreestyle: (item: FreestyleItem) => void;
}) {
  const [search, setSearch] = useDraftState('history', 'search', '', text);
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
  const freestyles = useQuery({
    queryKey: FREESTYLE_LIST_KEY,
    queryFn: () => api.listFreestyles(),
  });
  if (open !== null) {
    return (
      <ScenarioView
        api={api}
        item={open.item}
        scenarioIndex={open.scenario}
        onFreestyle={onFreestyle}
        onBack={() => {
          setOpen(null);
        }}
      />
    );
  }
  const items = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const needle = q.toLocaleLowerCase('uk');
  const made = (freestyles.data ?? []).filter((video) =>
    video.freestyle.request.prompt.toLocaleLowerCase('uk').includes(needle),
  );
  const empty = pages.isSuccess && items.length === 0 && made.length === 0;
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
          {made.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <h3 className="font-display text-base font-semibold">AI-відео</h3>
              <ul
                aria-label="AI-відео"
                className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 xl:grid-cols-5"
              >
                {made.map((video, index) => (
                  <li key={video.freestyle.id} className="min-w-0">
                    <FreestyleTile
                      item={video}
                      index={index}
                      onOpen={() => {
                        onFreestyle(video);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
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
      video={scenarioVideos(item, index)[0]?.url}
      onOpen={() => {
        onScenario(index);
      }}
    />
  ));
}

/** What a tile says under its picture: a Scenario's verdict, or a Reading's length. */
type TileFoot = { kind: 'rating'; rating: Rating | null } | { kind: 'note'; text: string };

/**
 * A tile's picture: a muted looping preview of a done video (a frame a second in
 * until the pointer is on it), or the plain tone.
 */
function TilePicture({
  index,
  video,
  children,
}: {
  index: number;
  video: string | undefined;
  children: ReactNode;
}) {
  if (video === undefined) {
    return (
      <span
        className={cn(
          'grid aspect-[4/5] w-full place-items-center overflow-hidden rounded-2xl p-2.5',
          TILE_TONES[index % TILE_TONES.length],
        )}
      >
        {children}
      </span>
    );
  }
  return (
    <span className="relative grid aspect-[4/5] w-full items-end overflow-hidden rounded-2xl bg-sunk p-2.5">
      <video
        aria-hidden
        src={`${video}#t=1`}
        muted
        loop
        playsInline
        preload="metadata"
        onMouseEnter={(event) => {
          void event.currentTarget.play().catch(() => undefined);
        }}
        onMouseLeave={(event) => {
          event.currentTarget.pause();
        }}
        className="absolute inset-0 size-full object-cover"
      />
      <span className="relative">{children}</span>
    </span>
  );
}

const TILE_TITLE =
  'block text-center font-display text-[15px] font-semibold [overflow-wrap:anywhere] text-white [text-shadow:0_1px_6px_rgb(0_0_0/.5)]';

/** A free-style AI video of the history: its newest done video, the prompt under it. */
function FreestyleTile({
  item,
  index,
  onOpen,
}: {
  item: FreestyleItem;
  index: number;
  onOpen: () => void;
}) {
  const { freestyle } = item;
  const video = doneVideos(item.renders)[0]?.url;
  return (
    <button
      type="button"
      aria-label={freestyle.request.prompt}
      disabled={freestyle.status === 'generating'}
      onClick={onOpen}
      className="flex w-full min-w-0 flex-col gap-1.5 text-left disabled:opacity-60"
    >
      <TilePicture index={index} video={video}>
        {video === undefined && <span className={TILE_TITLE}>Без відео</span>}
      </TilePicture>
      <span className="line-clamp-2 px-0.5 text-[13px] break-words text-muted-foreground">
        {freestyle.request.prompt}
      </span>
      <span className="px-0.5 font-mono text-xs text-subtle">{day(freestyle.createdAt)}</span>
    </button>
  );
}

/** One Scenario or Reading of the history: a tile with its title and what is under it. */
function ScenarioTile({
  title,
  index,
  foot,
  video,
  onOpen,
}: {
  title: string;
  index: number;
  foot: TileFoot;
  /** The newest done video of the Scenario, when it has one. */
  video?: string | undefined;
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
      <TilePicture index={index} video={video}>
        <span className={TILE_TITLE}>{title}</span>
      </TilePicture>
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
