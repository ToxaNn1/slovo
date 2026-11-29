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
  createRouter,
  type RouterHistory,
  RouterProvider,
} from '@tanstack/react-router';
import { createContext, type SubmitEvent, useContext, useState } from 'react';

import type { StudioApi } from './api';
import { Button } from './components/ui/button';

const ApiContext = createContext<StudioApi | null>(null);

function useStudioApi(): StudioApi {
  const api = useContext(ApiContext);
  if (api === null) throw new Error('useStudioApi outside <Studio>');
  return api;
}

const SESSION_KEY = ['studio', 'session'] as const;

function SignInForm() {
  const api = useStudioApi();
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
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        Пароль
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          className="rounded-md border px-3 py-2"
        />
      </label>
      {signIn.data?.kind === 'wrong-password' && <p role="alert">Неправильний пароль.</p>}
      <Button type="submit" disabled={password === '' || signIn.isPending}>
        Увійти
      </Button>
    </form>
  );
}

function Shell() {
  const api = useStudioApi();
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: () => api.session() });
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Студія Рупора</h1>
      {session.isPending ? null : session.data ? <p>Ви в студії.</p> : <SignInForm />}
    </main>
  );
}

/** The studio's page: the shell behind the owner's password. */
export function Studio({
  api,
  history,
  queryClient = new QueryClient(),
}: {
  api: StudioApi;
  history?: RouterHistory;
  queryClient?: QueryClient;
}) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: Shell }),
      history: history ?? createMemoryHistory(),
    }),
  );
  return (
    <ApiContext.Provider value={api}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApiContext.Provider>
  );
}
