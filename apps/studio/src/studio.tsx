import { type FreestyleItem, type Generation, STUDIO_SESSION_DAYS } from '@slovo/contracts/studio';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  type RouterHistory,
  RouterProvider,
  useLocation,
  useNavigate,
  useSearch,
} from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  type SubmitEvent,
  useCallback,
  useContext,
  useState,
} from 'react';

import type { StudioApi } from './api';
import {
  BigButton,
  Icon,
  Screen,
  RuporBadge,
  Segments,
  segmentClass,
  useWide,
} from './components/kit';
import { SpendCard, useSpend } from './features/spend/spend-line';
import { StudioUpdated } from './studio-updated';
import { browserDrafts, DraftScope, type Drafts } from './lib/drafts';
import { cn } from './lib/utils';
import { NewGeneration } from './features/generation/new-generation';
import { subjectText } from './features/generation/sample-scenario';
import { canvasFrameCutter, type FrameCutter } from './features/generation/video-frames';
import { FreestylePage, type FreestyleRecorder } from './features/freestyle/freestyle-page';
import { FramePreview, type FreestylePreview } from './features/freestyle/freestyle-preview';
import { frameRecorder } from './features/freestyle/freestyle-recorder';
import { PromptGuide } from './features/freestyle/prompt-guide';
import { HistoryPage } from './features/history/history-page';
import { MusicLibrary } from './features/music/music-page';
import {
  browserVideo,
  OverlayPage,
  type OverlayPreview,
  type OverlayRecorder,
  type VideoOpener,
} from './features/overlay/overlay-page';
import { PlayerOverlayPreview } from './features/overlay/overlay-preview';
import { PostPage } from './features/post/post-page';
import { ThumbSlide } from './features/post/post-slide';
import { canvasOverlayRecorder } from './features/overlay/overlay-recorder';
import { ReadingsPage } from './features/readings/readings-page';
import { PlayerPreview, type Preview, ScenariosPage } from './features/scenarios/scenarios-page';

/** What the studio's screens are given: the API and the browser parts tests replace. */
interface StudioDeps {
  api: StudioApi;
  cutFrames: FrameCutter;
  preview: Preview;
  openVideo: VideoOpener;
  overlayPreview: OverlayPreview;
  overlayRecorder: OverlayRecorder;
  freestylePreview: FreestylePreview;
  freestyleRecorder: FreestyleRecorder;
  drafts: Drafts;
}

const DepsContext = createContext<StudioDeps | null>(null);

function useDeps(): StudioDeps {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error('useDeps outside <Studio>');
  return deps;
}

const SESSION_KEY = ['studio', 'session'] as const;
const generationKey = (id: string) => ['studio', 'generation', id] as const;
/** The AI-відео just made from a Reading or a Scenario, for «AI-відео» to open in its editor. */
const OPENED_FREESTYLE_KEY = ['studio', 'freestyle', 'opened'] as const;

function SignInForm() {
  const { api } = useDeps();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [empty, setEmpty] = useState(false);
  const signIn = useMutation({
    mutationFn: () => api.signIn({ password }),
    onSuccess: (result) => {
      if (result.kind === 'signed-in') queryClient.setQueryData(SESSION_KEY, result.session);
    },
  });
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    setEmpty(password === '');
    if (password !== '') signIn.mutate();
  };
  const wrong = signIn.data?.kind === 'wrong-password' || empty;
  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-[18px] overflow-y-auto px-6 pt-[calc(env(safe-area-inset-top)+40px)] pb-3 text-center">
        <RuporBadge mood="waits" size={156} />
        <div>
          <h1 className="font-display text-[28px] leading-[1.15] font-semibold tracking-[-0.02em]">
            Студія Рупора
          </h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">SLOVO · приватний доступ</p>
        </div>
        <div className="mt-3 w-full text-left">
          <label
            htmlFor="studio-password"
            className="mb-2 ml-0.5 block text-sm font-semibold text-muted-foreground"
          >
            Пароль
          </label>
          <div className="relative">
            <input
              id="studio-password"
              type={shown ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
              className={cn(
                'h-14 w-full rounded-2xl border bg-sunk pr-28 pl-4 text-[17px] outline-none placeholder:text-subtle',
                wrong ? 'border-destructive' : 'border-transparent focus:border-primary',
              )}
            />
            <button
              type="button"
              onClick={() => {
                setShown(!shown);
              }}
              className="absolute top-1.5 right-1 h-11 px-3 text-sm font-semibold text-primary"
            >
              {shown ? 'Сховати' : 'Показати'}
            </button>
          </div>
          {wrong && (
            <p role="alert" className="mx-0.5 mt-2 text-sm text-destructive">
              {empty ? 'Введи пароль' : 'Неправильний пароль. Спробуй ще раз.'}
            </p>
          )}
          {signIn.isError && (
            <p role="alert" className="mx-0.5 mt-2 text-sm text-destructive">
              Забагато спроб або сервер не відповів. Спробуй пізніше.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-none flex-col gap-2 px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+12px)]">
        <BigButton type="submit" disabled={signIn.isPending}>
          {signIn.isPending ? 'Входимо…' : 'Увійти'}
        </BigButton>
        <p className="text-center text-[13px] text-subtle">
          Пристрій залишиться в системі {STUDIO_SESSION_DAYS} днів
        </p>
      </div>
    </form>
  );
}

const TABS = [
  { to: '/', label: 'Створити', icon: 'plus', also: ['/overlay', '/freestyle', '/post'] },
  { to: '/history', label: 'Історія', icon: 'grid', also: [] },
  { to: '/music', label: 'Музика', icon: 'note', also: [] },
] as const;

/** The screens with the tab bar: the three create modes, history and music. */
const TAB_PATHS: readonly string[] = TABS.flatMap((tab) => [tab.to, ...tab.also]);

function TabBar({ path }: { path: string }) {
  return (
    <nav
      aria-label="Розділи"
      className="grid flex-none grid-cols-3 bg-surface px-2 pt-0.5 pb-[calc(env(safe-area-inset-bottom)+4px)]"
    >
      {TABS.map((tab) => {
        const here = tab.to === path || tab.also.some((also) => also === path);
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={here ? 'page' : undefined}
            className="flex h-[54px] flex-col items-center justify-center gap-[3px] text-xs font-semibold text-subtle aria-[current=page]:text-primary"
          >
            <Icon name={tab.icon} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The desktop's tab bar: the sections down the left, the month's spend at the foot. */
function SideBar({ path }: { path: string }) {
  const { api } = useDeps();
  const spend = useSpend(api);
  return (
    <aside className="flex w-60 flex-none flex-col gap-1 border-r border-border bg-surface px-3.5 py-5.5">
      <div className="flex items-center gap-2.5 px-2.5 pb-5">
        <RuporBadge mood="happy" size={38} />
        <span className="font-display text-[17px] leading-tight font-semibold">Студія Рупора</span>
      </div>
      <nav aria-label="Розділи" className="flex flex-col gap-1">
        {TABS.map((tab) => {
          const here = tab.to === path || tab.also.some((also) => also === path);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={here ? 'page' : undefined}
              className="flex h-11 items-center gap-3 rounded-xl px-3 font-semibold text-muted-foreground hover:bg-side-hover aria-[current=page]:bg-side-active aria-[current=page]:text-primary"
            >
              <Icon name={tab.icon} />
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto">
        <SpendCard spend={spend} />
      </div>
    </aside>
  );
}

/** Рупор, Логотип, AI-відео: the three ways to make a video, on top of «Створити». */
export function CreateModes() {
  const path = useLocation({ select: (location) => location.pathname });
  const modes = [
    { to: '/', label: 'Рупор' },
    { to: '/overlay', label: 'Логотип' },
    { to: '/freestyle', label: 'AI-відео' },
    { to: '/post', label: 'Пост' },
  ] as const;
  return (
    <Segments label="Що створити">
      {modes.map((mode) => (
        <Link
          key={mode.to}
          to={mode.to}
          aria-current={mode.to === path ? 'page' : undefined}
          className={segmentClass}
        >
          {mode.label}
        </Link>
      ))}
    </Segments>
  );
}

function Shell() {
  const { api } = useDeps();
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: () => api.session() });
  const path = useLocation({ select: (location) => location.pathname });
  const wide = useWide();
  if (wide && session.data) {
    return (
      <div className="flex h-dvh w-full overflow-hidden [--bar-bottom:22px]">
        <SideBar path={path} />
        <main className="flex min-w-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    );
  }
  return (
    <div
      className={cn(
        'mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden',
        TAB_PATHS.includes(path)
          ? '[--bar-bottom:10px]'
          : '[--bar-bottom:calc(env(safe-area-inset-bottom)+12px)]',
      )}
    >
      {session.isPending ? null : session.data ? (
        <>
          <Outlet />
          {TAB_PATHS.includes(path) && <TabBar path={path} />}
        </>
      ) : (
        <SignInForm />
      )}
    </div>
  );
}

/** The URL's `?draft=`; the router types its search loosely, so it is read here once. */
function draftOf(search: unknown): string | undefined {
  if (typeof search !== 'object' || search === null || !('draft' in search)) return undefined;
  return typeof search.draft === 'string' && search.draft !== '' ? search.draft : undefined;
}

/** The URL keeps only a form draft's id; its fields stay in this browser (`lib/drafts`). */
const rootRoute = createRootRoute({
  component: Shell,
  validateSearch: (search: Record<string, unknown>): { draft?: string } => {
    const draft = draftOf(search);
    return draft === undefined ? {} : { draft };
  },
});
const generationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/generations/$id',
});

/** A page's form draft: its id in the URL, its fields in the browser's storage. */
function Drafted({ page, children }: { page: string; children: ReactNode }) {
  const { drafts } = useDeps();
  const search: unknown = useSearch({ strict: false });
  const draft = draftOf(search);
  const navigate = useNavigate();
  const onId = useCallback(
    (id: string) => {
      void navigate({
        to: '.',
        search: (previous: { draft?: string }) => ({ ...previous, draft: id }),
        replace: true,
      });
    },
    [navigate],
  );
  return (
    <DraftScope key={page} drafts={drafts} page={page} id={draft} onId={onId}>
      {children}
    </DraftScope>
  );
}

const drafted = (page: string, Screen: () => ReactNode) =>
  function DraftedScreen() {
    return (
      <Drafted page={page}>
        <Screen />
      </Drafted>
    );
  };

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: drafted('new-generation', NewGenerationScreen),
  }),
  generationRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/history',
    component: drafted('history', HistoryScreen),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/freestyle',
    component: drafted('freestyle', FreestyleScreen),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/freestyle/guide',
    component: PromptGuideScreen,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/overlay',
    component: drafted('overlay', OverlayScreen),
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/music', component: MusicScreen }),
  createRoute({ getParentRoute: () => rootRoute, path: '/post', component: PostScreen }),
]);

function NewGenerationScreen() {
  const { api, cutFrames } = useDeps();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const onReady = (generation: Generation) => {
    queryClient.setQueryData(generationKey(generation.id), generation);
    void navigate({ to: '/generations/$id', params: { id: generation.id } });
  };
  return (
    <NewGeneration api={api} cutFrames={cutFrames} onReady={onReady} modes={<CreateModes />} />
  );
}

/** The route's `$id`; the router types it loosely, so it is read here once. */
function idOf(params: unknown): string {
  if (typeof params !== 'object' || params === null || !('id' in params)) return '';
  return typeof params.id === 'string' ? params.id : '';
}

/** Opens a video just made from a Reading or a Scenario in «AI-відео»'s editor. */
function useOpenFreestyle() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return (item: FreestyleItem) => {
    queryClient.setQueryData(OPENED_FREESTYLE_KEY, item);
    void navigate({ to: '/freestyle' });
  };
}

function GenerationScreen() {
  const { api, preview } = useDeps();
  const params: unknown = generationRoute.useParams();
  const id = idOf(params);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const generation = queryClient.getQueryData<Generation>(generationKey(id));
  const [current, setCurrent] = useState(generation);
  const onFreestyle = useOpenFreestyle();
  const back = () => {
    void navigate({ to: '/' });
  };
  if (current === undefined) {
    return (
      <Screen title="Сценарії" onBack={back}>
        <p className="text-[15px] text-muted-foreground">
          Цієї генерації вже немає на екрані. Знайди її в <Link to="/history">історії</Link>.
        </p>
      </Screen>
    );
  }
  const onGeneration = (next: Generation) => {
    queryClient.setQueryData(generationKey(next.id), next);
    setCurrent(next);
  };
  if (current.kind === 'idea') {
    return (
      <ReadingsPage
        api={api}
        generation={current}
        sub={subjectText(current.request)}
        onBack={back}
        onFreestyle={onFreestyle}
      />
    );
  }
  return (
    <ScenariosPage
      api={api}
      generation={current}
      sub={subjectText(current.request)}
      onBack={back}
      onGeneration={onGeneration}
      onFreestyle={onFreestyle}
      preview={preview}
    />
  );
}

function DraftedGenerationScreen() {
  const params: unknown = generationRoute.useParams();
  return (
    <Drafted page={`generation-${idOf(params)}`}>
      <GenerationScreen />
    </Drafted>
  );
}

generationRoute.update({ component: DraftedGenerationScreen });

function HistoryScreen() {
  const { api } = useDeps();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const onFreestyle = useOpenFreestyle();
  return (
    <HistoryPage
      api={api}
      onFreestyle={onFreestyle}
      onOpenIdea={(generation) => {
        queryClient.setQueryData(generationKey(generation.id), generation);
        void navigate({ to: '/generations/$id', params: { id: generation.id } });
      }}
      onCreate={() => {
        void navigate({ to: '/' });
      }}
    />
  );
}

function OverlayScreen() {
  const { api, openVideo, overlayPreview, overlayRecorder } = useDeps();
  return (
    <OverlayPage
      api={api}
      openVideo={openVideo}
      preview={overlayPreview}
      recorder={overlayRecorder}
      modes={<CreateModes />}
    />
  );
}

function FreestyleScreen() {
  const { api, freestylePreview, freestyleRecorder } = useDeps();
  const queryClient = useQueryClient();
  // The video made from a Reading or a Scenario opens once; «AI-відео» from the tabs starts a new one.
  const [initial] = useState(() => {
    const opened = queryClient.getQueryData<FreestyleItem>(OPENED_FREESTYLE_KEY) ?? null;
    queryClient.removeQueries({ queryKey: OPENED_FREESTYLE_KEY });
    return opened;
  });
  return (
    <FreestylePage
      initial={initial}
      api={api}
      preview={freestylePreview}
      recorder={freestyleRecorder}
      modes={<CreateModes />}
      guide={
        // A new tab keeps the prompt typed so far.
        <Link
          to="/freestyle/guide"
          target="_blank"
          className="flex-none text-[13px] font-semibold text-primary"
        >
          Як писати промпт
        </Link>
      }
    />
  );
}

function PostScreen() {
  const { api } = useDeps();
  return (
    <PostPage api={api} words={(q) => api.words(q)} Slide={ThumbSlide} modes={<CreateModes />} />
  );
}

function PromptGuideScreen() {
  const navigate = useNavigate();
  return (
    <PromptGuide
      onBack={() => {
        void navigate({ to: '/freestyle' });
      }}
    />
  );
}

function MusicScreen() {
  const { api } = useDeps();
  return <MusicLibrary api={api} />;
}

/** The studio's page: sign-in, a new Generation, its Scenarios, history, a free-style video, our logo on a video and music. */
export function Studio({
  api,
  history,
  queryClient = new QueryClient(),
  cutFrames = canvasFrameCutter,
  preview = PlayerPreview,
  openVideo = browserVideo,
  overlayPreview = PlayerOverlayPreview,
  overlayRecorder = canvasOverlayRecorder,
  freestylePreview = FramePreview,
  freestyleRecorder = frameRecorder,
  drafts: givenDrafts,
  reload,
}: {
  api: StudioApi;
  history?: RouterHistory;
  queryClient?: QueryClient;
  cutFrames?: FrameCutter;
  preview?: Preview;
  openVideo?: VideoOpener;
  overlayPreview?: OverlayPreview;
  overlayRecorder?: OverlayRecorder;
  freestylePreview?: FreestylePreview;
  freestyleRecorder?: FreestyleRecorder;
  /** Where the forms' drafts are kept: this browser's `localStorage` unless a test gives its own. */
  drafts?: Drafts;
  /** Reloads the page once the studio was deployed since the tab opened. */
  reload?: () => void;
}) {
  const [router] = useState(() =>
    createRouter({ routeTree, history: history ?? createMemoryHistory() }),
  );
  const [drafts] = useState(() => givenDrafts ?? browserDrafts());
  return (
    <DepsContext.Provider
      value={{
        api,
        cutFrames,
        preview,
        openVideo,
        overlayPreview,
        overlayRecorder,
        freestylePreview,
        freestyleRecorder,
        drafts,
      }}
    >
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <StudioUpdated reload={reload} />
      </QueryClientProvider>
    </DepsContext.Provider>
  );
}
