import { useId, useRef, useState, type ReactNode } from 'react';

import { cn } from '../lib/utils';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Input, Textarea } from './ui/input';

/** A write waiting for its confirmation: what it does, and how it runs with the reason; the dialog stays open until `run` settles. */
export interface PendingWrite {
  readonly title: string;
  readonly confirm: string;
  /** A write that takes something away or rolls it back: the dialog reads «небезпечна дія». */
  readonly danger?: boolean;
  /** What the write changes, said under the title. */
  readonly text?: string;
  readonly run: (reason: string) => Promise<unknown>;
}

/**
 * The confirmation every admin write goes through: what changes, the reason
 * the Action log keeps (ADR 0088), and a confirm button that stays disabled
 * until a reason is typed, and a TOTP when the write asks for one. A refused
 * write stays open with the refusal, its TOTP cleared: a code works once.
 * A native modal `<dialog>`: the browser keeps focus inside, makes the page
 * inert and turns Esc or the back gesture into Скасувати.
 */
export function ConfirmDialog({
  title,
  children,
  onConfirm,
  onClose,
  refusalText,
  confirmLabel = 'Підтвердити',
  danger = false,
  asksReason = true,
  asksTotp = false,
}: {
  readonly title: string;
  /** What the write changes. */
  readonly children?: ReactNode;
  /** The write; the dialog closes once it succeeds. */
  readonly onConfirm: (reason: string, totp: string) => Promise<void>;
  readonly onClose: () => void;
  /** What the admin reads of a refused write. */
  readonly refusalText: (error: unknown) => string;
  /** What the confirm button says. */
  readonly confirmLabel?: string;
  /** Marks the write «небезпечна дія» and turns the confirm button red. */
  readonly danger?: boolean | undefined;
  /** Whether the write takes a reason; one that takes none confirms with an empty one. */
  readonly asksReason?: boolean;
  /** Whether the write takes a fresh TOTP; one that takes none confirms with an empty one. */
  readonly asksTotp?: boolean | undefined;
}) {
  const titleId = useId();
  const reasonId = useId();
  const totpId = useId();
  const [reason, setReason] = useState('');
  const [totp, setTotp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const missingReason = asksReason && reason.trim() === '';
  const missingTotp = asksTotp && totp.trim() === '';

  const confirm = () => {
    setBusy(true);
    setError(undefined);
    onConfirm(reason.trim(), totp.trim())
      .then(onClose)
      .catch((refusal: unknown) => {
        setTotp('');
        setError(refusalText(refusal));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Dialog
      aria-labelledby={titleId}
      className="max-w-[520px] p-0 backdrop:overflow-hidden backdrop:overscroll-contain"
      initialFocus={reasonRef}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2 px-6 pt-[22px]">
        <span
          className={cn(
            'self-start rounded-full px-[9px] py-[3px] text-[11.5px] font-semibold',
            danger ? 'bg-destructive-soft text-destructive' : 'bg-side-active text-primary',
          )}
        >
          {danger ? 'небезпечна дія' : 'підтвердження'}
        </span>
        <h2 id={titleId} className="font-display text-[17px] leading-[1.35] font-medium">
          {title}
        </h2>
      </div>
      <div className="flex flex-col gap-3.5 px-6 py-4 text-[13px]">
        {children}
        {asksReason && (
          <label htmlFor={reasonId} className="flex flex-col gap-1.5">
            <span className="text-[12.5px] text-muted-foreground after:content-['_*']">
              Причина
            </span>
            <Textarea
              ref={reasonRef}
              id={reasonId}
              rows={2}
              placeholder="Обовʼязково: піде в Журнал дій"
              className="resize-y text-[13.5px]"
              maxLength={500}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </label>
        )}
        {asksTotp && (
          <label htmlFor={totpId} className="flex flex-col gap-1.5">
            <span className="text-[12.5px] text-muted-foreground after:content-['_*']">
              Код із застосунку
            </span>
            <Input
              id={totpId}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={20}
              value={totp}
              onChange={(event) => {
                setTotp(event.target.value);
              }}
            />
          </label>
        )}
        {error === undefined ? null : (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 px-6 pt-3.5 pb-5">
        <Button variant="secondary" onClick={onClose}>
          Скасувати
        </Button>
        <Button
          className={cn(
            'font-semibold',
            danger && 'bg-destructive text-white hover:bg-destructive/90',
          )}
          disabled={busy || missingReason || missingTotp}
          onClick={confirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
