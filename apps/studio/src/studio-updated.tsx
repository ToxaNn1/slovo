import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { StudioUpdatedError } from './answer';
import { BigButton } from './components/kit';

/** Whether any studio call has met an answer this page's schemas do not accept. */
function useStudioUpdated(): boolean {
  const queryClient = useQueryClient();
  const [updated, setUpdated] = useState(false);
  useEffect(() => {
    const seen = (error: unknown) => {
      if (error instanceof StudioUpdatedError) setUpdated(true);
    };
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      // A failed attempt shows at once, before the query's retries run out.
      seen(event.query.state.fetchFailureReason);
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      seen(event.mutation?.state.error);
    });
    return () => {
      offQueries();
      offMutations();
    };
  }, [queryClient]);
  return updated;
}

const reloadPage = () => {
  window.location.reload();
};

/**
 * Over the whole page, instead of a screen's «Сервер не відповів», once a
 * call's answer did not match this tab's bundle: the studio was deployed
 * since the tab opened, and a reload brings the new one.
 */
export function StudioUpdated({ reload = reloadPage }: { reload?: (() => void) | undefined }) {
  if (!useStudioUpdated()) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-6">
      <div
        role="alertdialog"
        aria-labelledby="studio-updated"
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-surface p-5 text-center"
      >
        <p id="studio-updated" className="text-[17px] font-semibold">
          Студію оновлено — перезавантаж сторінку
        </p>
        <BigButton type="button" onClick={reload}>
          Перезавантажити
        </BigButton>
      </div>
    </div>
  );
}
