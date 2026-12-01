import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';

import { routeTree } from './routeTree.gen';

/**
 * The admin's router, under `/admin` where the backend serves it (ADR 0088).
 * A move to another page runs as a view transition (styles.css: «Page
 * transitions»); a filter or search change on the same page swaps at once.
 * Browsers without view transitions just swap the page.
 */
export function createAdminRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    basepath: '/admin',
    defaultViewTransition: { types: ({ pathChanged }) => (pathChanged ? ['page'] : false) },
    ...(history === undefined ? {} : { history }),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAdminRouter>;
  }
}

/** The whole admin: its data cache and its routes, made once per mount. */
export function Admin() {
  const [router] = useState(() => createAdminRouter());
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
