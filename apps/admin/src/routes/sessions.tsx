import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { adminApi } from '../api';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { forgetSignedOut } from '../session';
import { formatMoment } from '../format';

export const Route = createFileRoute('/sessions')({
  component: Sessions,
});

/** «Мої сесії»: the signed-in Admin user's sessions, and «Вийти всюди». */
function Sessions() {
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => adminApi.sessions() });
  const everywhere = useMutation({
    mutationFn: () => adminApi.signOutEverywhere(),
    onSuccess: () => forgetSignedOut(queryClient),
  });
  return (
    <section aria-label="Мої сесії" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          Сесія закінчується після 8 годин без дій і через 30 днів після входу.
        </p>
        <Button
          variant="danger"
          disabled={everywhere.isPending}
          onClick={() => {
            everywhere.mutate();
          }}
        >
          Вийти всюди
        </Button>
      </div>
      <ul
        aria-label="Сесії"
        aria-busy={sessions.isPending}
        className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-panel"
      >
        {sessions.isPending
          ? [0, 1, 2].map((index) => (
              <li key={index} className="flex items-center gap-3 px-[18px] py-3.5">
                <Skeleton className="h-3.5 w-3/5" />
              </li>
            ))
          : null}
        {(sessions.data?.sessions ?? []).map((session) => (
          <li
            key={session.createdAt}
            className="flex flex-wrap items-center gap-3 px-[18px] py-3 text-[13px]"
          >
            <span className="grow">
              Вхід {formatMoment(session.createdAt)} · остання дія{' '}
              {formatMoment(session.lastSeenAt)}
            </span>
            {session.current ? (
              <span className="rounded-[20px] bg-ok-soft px-[9px] py-[3px] text-[11.5px] font-semibold text-ok">
                ця сесія
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
