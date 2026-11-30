import type { GroupPostState, RenderState } from '@slovo/contracts/studio';
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';

import { cn } from '../../lib/utils';

/** A done Render whose group post is still on its way: the page keeps polling it. */
export const groupPending = (state: RenderState | undefined) =>
  state?.status === 'done' && state.group === 'pending';

/**
 * The Telegram group post of a done Render: «Надіслано в Telegram-групу»
 * once sent, «Надіслати ще раз» when it failed, nothing while it is on its
 * way or when no group is set. A resend refetches the Render under `queryKey`.
 */
export function GroupPost({
  group,
  send,
  queryKey,
  buttonClassName,
}: {
  group: GroupPostState;
  send: () => Promise<void>;
  queryKey: QueryKey;
  buttonClassName?: string;
}) {
  const queryClient = useQueryClient();
  const resend = useMutation({
    mutationFn: send,
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
  if (resend.isSuccess || group === 'sent') {
    return (
      <p
        role="status"
        className="flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-surface px-3.5 text-[15px]"
      >
        <span className="size-2.5 flex-none rounded-full bg-ok" />
        Надіслано в Telegram-групу
      </p>
    );
  }
  if (group !== 'failed') return null;
  return (
    <>
      <button
        type="button"
        className={cn(
          'flex min-h-12 w-full items-center justify-center rounded-[14px] bg-surface px-4 text-base font-medium disabled:opacity-50',
          buttonClassName,
        )}
        disabled={resend.isPending}
        onClick={() => {
          resend.mutate();
        }}
      >
        {resend.isPending ? 'Надсилаємо…' : 'Надіслати ще раз'}
      </button>
      {resend.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося надіслати в групу. Спробуйте ще раз.
        </p>
      )}
    </>
  );
}
