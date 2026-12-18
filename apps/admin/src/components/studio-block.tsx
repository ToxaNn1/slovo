import { adminApiContract } from '@slovo/contracts/admin-api';
import type { AdminStudioAction } from '@slovo/contracts/studio';
import { useQuery } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';

import { adminApi } from '../api';
import { FAILED_TEXT, refusalOf } from '../refusal';
import { useAdminWrite } from './admin-write';
import { ConfirmDialog } from './confirm-dialog';
import { Button } from './ui/button';
import { Loading, Skeleton } from './ui/skeleton';

const inputClass =
  'h-10 min-w-0 rounded-[12px] border border-white/20 bg-white/15 px-3 text-sm text-white placeholder:text-white/60 focus-visible:outline-2 focus-visible:outline-white';
/** A button on the deep card: a faint white glass. */
const glass = 'font-semibold bg-white/15 text-white hover:bg-white/25';
const MIN_PASSWORD = 12;
const MAX_MONTHLY_USD = 1000;

interface Pending {
  readonly title: string;
  readonly confirm: string;
  readonly danger?: boolean;
  readonly run: () => Promise<unknown>;
  /** What the block says once the write is done. */
  readonly done: string;
}

const failedText = () => FAILED_TEXT;
const devices = (count: number) => {
  const tens = count % 100;
  const ones = count % 10;
  if (ones === 1 && tens !== 11) return `${String(count)} пристрій`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${String(count)} пристрої`;
  return `${String(count)} пристроїв`;
};

/**
 * The «Студія» block of Безпека, a Власник's alone (spec #2242): who is signed
 * in to Студія Рупора and whether it renders on the server, its three actions,
 * and the monthly cap of the model's spend.
 */
export function StudioBlock() {
  const state = useQuery({
    queryKey: ['studio'],
    queryFn: () => adminApi.studio(),
    retry: false,
  });
  const act = useAdminWrite((action: AdminStudioAction) => adminApi.studioAction(action));
  const limit = useAdminWrite(adminApi.setStudioMonthlyLimit);
  const [pending, setPending] = useState<Pending | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [password, setPassword] = useState('');

  const studio = state.data?.studio;
  const off = refusalOf(adminApiContract.studio, state.error)?.code === 'NOT_FOUND';

  function onPassword(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) return;
    setPending({
      title: 'Змінити пароль студії?',
      confirm: 'Змінити пароль',
      run: async () => {
        await act.mutateAsync({ action: 'change-password', password });
        setPassword('');
      },
      done: 'Пароль студії змінено. Пристрої, що вже увійшли, лишаються в студії.',
    });
  }

  return (
    <section
      aria-label="Студія"
      className="silk-deep silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4"
    >
      <h2 className="font-display text-base font-semibold">Студія</h2>
      {off ? (
        <p className="text-sm text-white/75">Студія Рупора вимкнена на цьому сервері.</p>
      ) : state.isError ? (
        <p role="alert" className="text-sm font-semibold text-white">
          Не вдалося завантажити. Спробуйте ще раз.
        </p>
      ) : studio === undefined ? (
        state.isPending ? (
          <Loading className="flex flex-col gap-2.5">
            <Skeleton className="h-3.5 w-4/5 bg-white/20" />
            <Skeleton className="h-3.5 w-1/2 bg-white/20" />
            <Skeleton className="mt-1 h-10 w-full bg-white/15" />
          </Loading>
        ) : null
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <p className="font-semibold">
            {studio.serverRender
              ? 'Серверний рендер увімкнено.'
              : `Серверний рендер вимкнено після ${String(studio.failuresInRow)} невдач поспіль: відео рендеряться в браузері.`}
          </p>
          <p className="text-white/80">Увійшли: {devices(studio.signedInDevices)}.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="ghost"
              className={glass}
              onClick={() => {
                setPending({
                  title: 'Вийти з усіх пристроїв?',
                  confirm: 'Вийти з усіх',
                  danger: true,
                  run: () => act.mutateAsync({ action: 'sign-out-everywhere' }),
                  done: 'Усі пристрої вийшли зі студії.',
                });
              }}
            >
              Вийти з усіх пристроїв
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className={glass}
              disabled={studio.serverRender && studio.failuresInRow === 0}
              onClick={() => {
                setPending({
                  title: 'Увімкнути серверний рендер?',
                  confirm: 'Увімкнути',
                  run: () => act.mutateAsync({ action: 'enable-server-render' }),
                  done: 'Серверний рендер увімкнено.',
                });
              }}
            >
              Увімкнути серверний рендер
            </Button>
          </div>
          <form
            aria-label="Змінити пароль студії"
            onSubmit={onPassword}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex grow flex-col gap-1 text-xs font-medium text-white/85">
              Новий пароль студії
              <input
                type="password"
                autoComplete="new-password"
                className={inputClass}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                }}
              />
              <span className="text-[12px] text-white/70">Щонайменше {MIN_PASSWORD} символів.</span>
            </label>
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              className={`${glass} h-10 font-semibold`}
              disabled={password.length < MIN_PASSWORD}
            >
              Змінити пароль студії
            </Button>
          </form>
          <MonthlyLimit
            key={studio.monthlyUsd}
            monthlyUsd={studio.monthlyUsd}
            onChange={(monthlyUsd) => {
              setPending({
                title: `Змінити місячний ліміт студії з $${String(studio.monthlyUsd)} на $${String(monthlyUsd)}?`,
                confirm: 'Змінити ліміт',
                run: () => limit.mutateAsync({ monthlyUsd }),
                done: `Місячний ліміт студії: $${String(monthlyUsd)}.`,
              });
            }}
          />
          {done === null ? null : (
            <p role="status" className="font-semibold">
              {done}
            </p>
          )}
        </div>
      )}
      {pending === null ? null : (
        <ConfirmDialog
          title={pending.title}
          confirmLabel={pending.confirm}
          danger={pending.danger}
          asksReason={false}
          onConfirm={async () => {
            await pending.run();
            setDone(pending.done);
          }}
          onClose={() => {
            setPending(null);
          }}
          refusalText={failedText}
        />
      )}
    </section>
  );
}

function MonthlyLimit({
  monthlyUsd,
  onChange,
}: {
  monthlyUsd: number;
  onChange: (monthlyUsd: number) => void;
}) {
  const [draft, setDraft] = useState(String(monthlyUsd));
  const value = Number(draft.replace(',', '.'));
  const valid =
    draft.trim() !== '' && Number.isFinite(value) && value >= 1 && value <= MAX_MONTHLY_USD;

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid && value !== monthlyUsd) onChange(value);
  }

  return (
    <form
      aria-label="Місячний ліміт студії"
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3"
    >
      <label className="flex grow flex-col gap-1 text-xs font-medium text-white/85">
        Місячний ліміт, $
        <input
          inputMode="decimal"
          className={inputClass}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </label>
      <Button
        type="submit"
        size="sm"
        variant="ghost"
        className={`${glass} h-10 font-semibold`}
        disabled={!valid || value === monthlyUsd}
      >
        Змінити ліміт
      </Button>
    </form>
  );
}
