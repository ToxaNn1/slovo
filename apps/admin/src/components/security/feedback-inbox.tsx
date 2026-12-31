import { type AdminApiOutputs, FEEDBACK_PAGE_SIZE } from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { useAdminWrite } from '../admin-write';
import { Pager } from '../pager';
import { Button } from '../ui/button';
import { Loading, SkeletonBody } from '../ui/skeleton';
import { Block } from './block';

type KeptFeedback = AdminApiOutputs['feedback']['list']['feedback'][number];

const FEEDBACK_KINDS: Record<KeptFeedback['kind'], string> = {
  idea: 'Ідея',
  bug: 'Помилка',
  other: 'Інше',
};

/**
 * «Побажання» (ADR 0245): what readers wrote from Settings › «Допомога»,
 * newest first, a page at a time, each with its reply email, the versions it
 * came from and the Support code, which finds its reader below.
 */
export function FeedbackInbox({ onFindReader }: { readonly onFindReader: (code: string) => void }) {
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const listed = useQuery({
    queryKey: ['feedback', unreadOnly, page],
    queryFn: () =>
      adminApi.feedback.list({
        ...(unreadOnly ? { unread: 'true' as const } : {}),
        ...(page === 1 ? {} : { page }),
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const mark = useAdminWrite(adminApi.feedback.markRead);
  const unread = listed.data?.unread ?? 0;
  return (
    <Block
      title="Побажання"
      note={unread === 0 ? 'усе прочитано' : `${String(unread)} нове`}
      failed={listed.isError}
    >
      <label className="flex items-center gap-2 text-[13px] font-medium">
        <input
          type="checkbox"
          className="owner-check size-[18px] flex-none"
          checked={unreadOnly}
          onChange={(event) => {
            setUnreadOnly(event.target.checked);
            setPage(1);
          }}
        />
        Лише нові
      </label>
      {listed.isPending ? (
        <Loading>
          <SkeletonBody shape="text" rows={4} />
        </Loading>
      ) : null}
      {listed.data?.total === 0 ? (
        <p className="text-sm text-muted-foreground">Побажань ще немає.</p>
      ) : null}
      <div className="flex flex-col gap-2">
        {(listed.data?.feedback ?? []).map((kept) => (
          <article
            key={kept.id}
            aria-label={`${FEEDBACK_KINDS[kept.kind]} ${formatMoment(kept.receivedAt)}`}
            className="flex min-w-0 flex-col gap-2 rounded-[18px] bg-row px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold">{FEEDBACK_KINDS[kept.kind]}</span>
              {kept.readAt === null ? (
                <span className="rounded-full bg-primary-soft px-2 py-px text-[11px] font-semibold text-primary">
                  нове
                </span>
              ) : null}
              <span className="text-subtle">{formatMoment(kept.receivedAt)}</span>
              <span className="font-mono text-subtle">
                {kept.editionId} · {kept.appVersion}
                {kept.deviceModel === '' ? '' : ` · ${kept.deviceModel}`}
              </span>
            </div>
            <p className="text-[13px] break-words whitespace-pre-wrap">{kept.text}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              {kept.replyEmail === null ? (
                <span className="text-subtle">без пошти</span>
              ) : (
                <a
                  href={`mailto:${kept.replyEmail}`}
                  className="font-medium break-all text-primary no-underline hover:underline"
                >
                  {kept.replyEmail}
                </a>
              )}
              <button
                type="button"
                title="Знайти читача серед анонімних"
                className="font-mono text-primary hover:underline"
                onClick={() => {
                  onFindReader(kept.supportCode);
                }}
              >
                {kept.supportCode}
              </button>
              <Button
                type="button"
                variant="secondary"
                className="ml-auto h-8 px-3 text-xs"
                disabled={mark.isPending}
                onClick={() => {
                  mark.mutate({ id: kept.id, read: kept.readAt === null });
                }}
              >
                {kept.readAt === null ? 'Прочитано' : 'Непрочитане'}
              </Button>
            </div>
          </article>
        ))}
      </div>
      {listed.data === undefined || listed.data.total === 0 ? null : (
        <Pager
          label="Сторінки побажань"
          page={page}
          pageSize={FEEDBACK_PAGE_SIZE}
          total={listed.data.total}
          onPage={setPage}
        />
      )}
    </Block>
  );
}
