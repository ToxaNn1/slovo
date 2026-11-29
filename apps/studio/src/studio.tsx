import type { Generation } from '@slovo/contracts/studio';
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
  useNavigate,
} from '@tanstack/react-router';
import { createContext, type SubmitEvent, useContext, useState } from 'react';

import type { StudioApi } from './api';
import { Button } from './components/ui/button';
import { NewGeneration } from './features/generation/new-generation';
import { subjectText } from './features/generation/sample-scenario';
import { canvasFrameCutter, type FrameCutter } from './features/generation/video-frames';
import { FreestylePage, type FreestyleRecorder } from './features/freestyle/freestyle-page';
import { FramePreview, type FreestylePreview } from './features/freestyle/freestyle-preview';
import { frameRecorder } from './features/freestyle/freestyle-recorder';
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
import { canvasOverlayRecorder } from './features/overlay/overlay-recorder';
import { type BrowserRenderer, canvasRecorder } from './features/render/browser-render';
import { PlayerPreview, type Preview, ScenariosPage } from './features/scenarios/scenarios-page';
import { SpendLine } from './features/spend/spend-line';

/** What the studio's screens are given: the API and the browser parts tests replace. */
interface StudioDeps {
  api: StudioApi;
  cutFrames: FrameCutter;
  preview: Preview;
  browserRenderer: BrowserRenderer;
  openVideo: VideoOpener;
  overlayPreview: OverlayPreview;
  overlayRecorder: OverlayRecorder;
  freestylePreview: FreestylePreview;
  freestyleRecorder: FreestyleRecorder;
}

const DepsContext = createContext<StudioDeps | null>(null);

function useDeps(): StudioDeps {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error('useDeps outside <Studio>');
  return deps;
}

const SESSION_KEY = ['studio', 'session'] as const;
const generationKey = (id: string) => ['studio', 'generation', id] as const;

function SignInForm() {
  const { api } = useDeps();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: () => api.signIn({ password }),
    onSuccess: (result) => {
      if (result.kind === 'signed-in') queryClient.setQueryData(SESSION_KEY, result.session);
    },
  });
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    signIn.mutate();
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-1 flex-col justify-end gap-4 pb-6">
      <p className="text-sm text-muted-foreground">
        Студія тільки для власника. Пристрій пам’ятає вхід 90 днів.
      </p>
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        Пароль
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          className="rounded-[10px] border border-border bg-surface px-3 py-2.5 text-base text-foreground"
        />
      </label>
      {signIn.data?.kind === 'wrong-password' && (
        <p role="alert" className="text-sm text-destructive">
          Неправильний пароль.
        </p>
      )}
      {signIn.isError && (
        <p role="alert" className="text-sm text-destructive">
          Забагато спроб або сервер не відповів. Спробуй пізніше.
        </p>
      )}
      <Button
        type="submit"
        className="h-12 text-base"
        disabled={password === '' || signIn.isPending}
      >
        Увійти
      </Button>
    </form>
  );
}

const TABS = [
  { to: '/', label: 'Нова' },
  { to: '/history', label: 'Історія' },
  { to: '/freestyle', label: 'Довільне' },
  { to: '/overlay', label: 'Логотип' },
  { to: '/music', label: 'Музика' },
] as const;

function TabBar() {
  return (
    <nav
      aria-label="Розділи"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-[480px] grid-cols-5">
        {TABS.map((tab) => (
          <li key={tab.to}>
            <Link
              to={tab.to}
              activeOptions={{ exact: true }}
              className="flex h-14 items-center justify-center text-sm text-muted-foreground aria-[current=page]:font-medium aria-[current=page]:text-primary"
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Shell() {
  const { api } = useDeps();
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: () => api.session() });
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col gap-5 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <header className="flex flex-col gap-1">
          <h1 className="font-[Unbounded_Variable] text-2xl font-semibold">Студія Рупора</h1>
          {session.data && <SpendLine api={api} />}
        </header>
        {session.isPending ? null : session.data ? <Outlet /> : <SignInForm />}
      </main>
      {session.data && <TabBar />}
    </div>
  );
}

const rootRoute = createRootRoute({ component: Shell });
const generationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/generations/$id',
});
const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: NewGenerationScreen }),
  generationRoute,
  createRoute({ getParentRoute: () => rootRoute, path: '/history', component: HistoryScreen }),
  createRoute({ getParentRoute: () => rootRoute, path: '/freestyle', component: FreestyleScreen }),
  createRoute({ getParentRoute: () => rootRoute, path: '/overlay', component: OverlayScreen }),
  createRoute({ getParentRoute: () => rootRoute, path: '/music', component: MusicScreen }),
]);

function NewGenerationScreen() {
  const { api, cutFrames } = useDeps();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const onReady = (generation: Generation) => {
    queryClient.setQueryData(generationKey(generation.id), generation);
    void navigate({ to: '/generations/$id', params: { id: generation.id } });
  };
  return <NewGeneration api={api} cutFrames={cutFrames} onReady={onReady} />;
}

/** The route's `$id`; the router types it loosely, so it is read here once. */
function idOf(params: unknown): string {
  if (typeof params !== 'object' || params === null || !('id' in params)) return '';
  return typeof params.id === 'string' ? params.id : '';
}

function GenerationScreen() {
  const { api, preview, browserRenderer } = useDeps();
  const params: unknown = generationRoute.useParams();
  const id = idOf(params);
  const queryClient = useQueryClient();
  const generation = queryClient.getQueryData<Generation>(generationKey(id));
  const [current, setCurrent] = useState(generation);
  if (current === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        Цієї генерації вже немає на екрані. Знайди її в <Link to="/history">історії</Link>.
      </p>
    );
  }
  const onGeneration = (next: Generation) => {
    queryClient.setQueryData(generationKey(next.id), next);
    setCurrent(next);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Про що: {subjectText(current.request)}</p>
      <ScenariosPage
        api={api}
        generation={current}
        onGeneration={onGeneration}
        preview={preview}
        browserRenderer={browserRenderer}
      />
    </div>
  );
}

generationRoute.update({ component: GenerationScreen });

function HistoryScreen() {
  const { api, browserRenderer } = useDeps();
  return <HistoryPage api={api} browserRenderer={browserRenderer} />;
}

function OverlayScreen() {
  const { api, openVideo, overlayPreview, overlayRecorder } = useDeps();
  return (
    <OverlayPage
      api={api}
      openVideo={openVideo}
      preview={overlayPreview}
      recorder={overlayRecorder}
    />
  );
}

function FreestyleScreen() {
  const { api, freestylePreview, freestyleRecorder } = useDeps();
  return <FreestylePage api={api} preview={freestylePreview} recorder={freestyleRecorder} />;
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
  browserRenderer = canvasRecorder,
  openVideo = browserVideo,
  overlayPreview = PlayerOverlayPreview,
  overlayRecorder = canvasOverlayRecorder,
  freestylePreview = FramePreview,
  freestyleRecorder = frameRecorder,
}: {
  api: StudioApi;
  history?: RouterHistory;
  queryClient?: QueryClient;
  cutFrames?: FrameCutter;
  preview?: Preview;
  browserRenderer?: BrowserRenderer;
  openVideo?: VideoOpener;
  overlayPreview?: OverlayPreview;
  overlayRecorder?: OverlayRecorder;
  freestylePreview?: FreestylePreview;
  freestyleRecorder?: FreestyleRecorder;
}) {
  const [router] = useState(() =>
    createRouter({ routeTree, history: history ?? createMemoryHistory() }),
  );
  return (
    <DepsContext.Provider
      value={{
        api,
        cutFrames,
        preview,
        browserRenderer,
        openVideo,
        overlayPreview,
        overlayRecorder,
        freestylePreview,
        freestyleRecorder,
      }}
    >
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </DepsContext.Provider>
  );
}
