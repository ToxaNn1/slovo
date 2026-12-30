import {
  ACCOUNTS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  FEEDBACK_PAGE_SIZE,
  AccessRefusalSchema,
  ACTION_PAGE_SIZE,
  adminApiContract,
  type AdminApiOutputs,
  type AnonymousReader,
  type AlertThresholdKey,
  COUNTER_LIMITS,
  type CounterLimit,
  type SignInLimit,
} from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useSearch } from '@tanstack/react-router';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import type { z } from 'zod';

import { countText } from '../count';
import { signInMethodsText } from '../account-records';
import { changeOf, ROLE_LABELS, THRESHOLD_LABELS, whatOf } from '../action-texts';
import { adminApi } from '../api';
import { useAdminWrite } from '../components/admin-write';
import {
  Columns,
  cssGradient,
  Donut,
  type Gradient,
  HalfGauge,
  Ring,
  SilkArea,
} from '../components/charts';
import { ConfirmDialog, type PendingWrite } from '../components/confirm-dialog';
import { Pager } from '../components/pager';
import { StudioBlock } from '../components/studio-block';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Loading, Skeleton, SkeletonBody } from '../components/ui/skeleton';
import { refusalText } from '../refusal';
import { useSignedInAdmin } from '../session';
import { DEFAULT_PERIOD, PERIOD_LABELS } from '../filters';
import { formatMoment } from '../format';
import { NO_DATA } from '../components/no-data';

export const Route = createFileRoute('/security')({
  component: Security,
});

type Role = 'owner' | 'admin';
type AccessRefusal = z.infer<typeof AccessRefusalSchema>;
type Action = AdminApiOutputs['actions']['actions'][number];
type AlertThreshold = AdminApiOutputs['alertThresholds']['thresholds'][number];
type DayCount = AdminApiOutputs['listAccounts']['signupsPerDay'][number];

const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;
/** A chart's name read aloud: its title, then each day and its count. */
const daysLabel = (title: string, days: readonly DayCount[]) =>
  `${title}: ${days.map(({ date, count }) => `${dayMonth(date)} — ${String(count)}`).join(', ')}`;

/** A count a day as columns; `accent` picks the days drawn warm. */
function DayColumns({
  title,
  days,
  height,
  labels = false,
  accent,
}: {
  title: string;
  days: readonly DayCount[];
  height: number;
  labels?: boolean;
  accent: (day: DayCount, index: number) => boolean;
}) {
  return (
    <div role="img" aria-label={daysLabel(title, days)}>
      <Columns
        height={height}
        values={false}
        labels={labels}
        columns={days.map((day, index) => ({
          label: dayMonth(day.date),
          value: day.count,
          ...(accent(day, index) ? { accent: 'peach' as const } : {}),
        }))}
      />
    </div>
  );
}

const REFUSALS: Readonly<Record<AccessRefusal['refusal'], string>> = {
  taken: 'Ця пошта вже має доступ.',
  self: 'Свою роль і свій доступ змінює інший Власник.',
  unknown: 'Цього вже немає: оновіть сторінку.',
  'name-taken': 'Цю назву вже видано; оберіть іншу.',
};

const inputClass = 'silk-field h-11 min-w-0';
/** A row of a list inside a card of the design «Шовк». */
const rowClass = 'flex flex-wrap items-center gap-3 rounded-[16px] bg-row px-4 py-3 text-[13px]';

/** Rows of a list while it loads: silk placeholders of a row's height. */
function RowsLoading({ rows = 3 }: { readonly rows?: number }) {
  return Array.from({ length: rows }, (_, index) => (
    <li key={index} aria-hidden className={rowClass}>
      <Skeleton className="size-8 flex-none rounded-full" />
      <Skeleton className="h-3.5 w-2/5" />
      <Skeleton className="ml-auto h-3 w-16" />
    </li>
  ));
}
const headClass = 'px-3 py-[9px] font-normal';
const cellClass = 'bg-row px-3 py-3 first:rounded-l-[14px] last:rounded-r-[14px]';

/** A reader's platform as the owner reads it, a dash when its events named none. */
function platformName(platform: AnonymousReader['platform']): string {
  if (platform === 'android') return 'Android';
  if (platform === 'ios') return 'iOS';
  return '—';
}
/** A row of the Action log: one line of 12px text, cut where its fixed column ends. */
const logCellClass =
  'truncate bg-row px-3 py-2.5 text-xs first:rounded-l-[14px] last:rounded-r-[14px]';

/** What the Власник reads of a refused write. */
const refusalOf = (error: unknown): string =>
  // `setRole` declares the most: every other Безпека write declares these or fewer.
  refusalText(adminApiContract.setRole, error, {
    PRECONDITION_FAILED: 'Це останній Власник: спершу зробіть Власником когось іншого.',
    CONFLICT: ({ refusal }) => REFUSALS[refusal],
    TOTP_REQUIRED: 'Введіть свіжий код із застосунку.',
    WRONG_CODE: ({ attemptsLeft }) =>
      `Код неправильний або вже використаний. Спроб лишилося: ${String(attemptsLeft)}.`,
    TOO_MANY_REQUESTS: ({ retryAfterSeconds }) =>
      `Забагато неправильних кодів. Спробуйте за ${String(Math.ceil(retryAfterSeconds / 60))} хв.`,
  });

/** Giving the role Власник takes a fresh TOTP of the caller; any other role takes none. */
const givesOwner = (role: Role) => role === 'owner';

/** Who wrote a row of the Action log. */
function authorOf(who: Action['who']): string {
  switch (who.kind) {
    case 'admin-user':
      return who.email;
    case 'agent':
      return `Агент ${who.name}`;
    case 'command':
      return `команда ${who.command}`;
  }
}

/** A block of Безпека; `failed` says its read did not load rather than leave it empty. */
function Block({
  title,
  note,
  failed = false,
  className = '',
  children,
}: {
  title: string;
  /** The small mono line beside the title. */
  note?: string;
  failed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`silk-card silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {note === undefined ? null : (
          <span className="font-mono text-[11px] text-subtle">{note}</span>
        )}
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити.
        </p>
      ) : null}
      {children}
    </section>
  );
}

/** A write of Безпека, which may take a fresh TOTP beside the reason; `totp` is empty when it takes none. */
interface SecurityWrite extends Omit<PendingWrite, 'run'> {
  readonly asksTotp?: boolean;
  readonly run: (reason: string, totp: string) => Promise<unknown>;
}
type Confirm = (write: SecurityWrite) => void;

/** Безпека: a Власник only; an Адмін reads why it stays closed. */
function Security() {
  const admin = useSignedInAdmin();
  if (admin?.role !== 'owner') {
    return (
      <section aria-label="Безпека" className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">Безпека відкрита лише Власнику.</p>
      </section>
    );
  }
  return <OwnerSecurity email={admin.email} />;
}

function OwnerSecurity({ email }: { email: string }) {
  const [pending, setPending] = useState<SecurityWrite | null>(null);
  // The Support code the anonymous readers are found by: typed there, or a Feedback's.
  const [readerCode, setReaderCode] = useState('');
  return (
    <section aria-label="Безпека" className="flex flex-col gap-4">
      <Summary />
      <div className="grid grid-cols-2 gap-4 max-[1000px]:grid-cols-1">
        <People self={email} confirm={setPending} />
        <AgentTokens confirm={setPending} />
      </div>
      <ReaderAccounts confirm={setPending} />
      <FeedbackInbox onFindReader={setReaderCode} />
      <AnonymousReaders key={readerCode} supportCode={readerCode} onFind={setReaderCode} />
      <SignInCounts />
      <AlertThresholds confirm={setPending} />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] gap-4 max-[1000px]:grid-cols-1">
        <StudioBlock />
        <ActionLog />
      </div>
      {pending === null ? null : (
        <ConfirmDialog
          title={pending.title}
          confirmLabel={pending.confirm}
          danger={pending.danger}
          asksTotp={pending.asksTotp}
          onConfirm={async (reason, totp) => {
            await pending.run(reason, totp);
          }}
          onClose={() => {
            setPending(null);
          }}
          refusalText={refusalOf}
        />
      )}
    </section>
  );
}

/** A tile of the summary: a ring with its figure, a title and a note. */
function Tile({
  title,
  figure,
  percent,
  gradient,
  note,
}: {
  title: string;
  /** The figure, `loading` while it is read, or undefined when its read failed. */
  figure: number | 'loading' | undefined;
  percent: number;
  gradient: Gradient;
  note: string;
}) {
  return (
    <li className="silk-card silk-rise flex items-center gap-4 rounded-[28px] p-5 max-[760px]:rounded-[22px] max-[760px]:p-4">
      <div className="relative">
        <Ring percent={typeof figure === 'number' ? percent : 0} gradient={gradient} size={58} />
        <span className="absolute inset-0 grid place-items-center font-display text-base font-bold">
          {figure === 'loading' ? <Skeleton className="h-4 w-6" /> : (figure ?? '—')}
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-[3px]">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-[11.5px] text-subtle">{note}</span>
      </div>
    </li>
  );
}

/** The figures over Безпека, read from the same queries as its blocks. */
function Summary() {
  const people = useQuery({ queryKey: ['people'], queryFn: () => adminApi.people(), retry: false });
  const tokens = useQuery({
    queryKey: ['agent-tokens'],
    queryFn: () => adminApi.agentTokens(),
    retry: false,
  });
  const readers = useQuery({
    queryKey: ['reader-accounts', '', 1],
    queryFn: () => adminApi.listAccounts({}),
    retry: false,
  });
  const everyone = people.data?.people ?? [];
  const owners = everyone.filter((person) => person.role === 'owner').length;
  const issued = tokens.data?.tokens ?? [];
  const active = issued.filter((token) => token.revokedAt === null).length;
  const revoked = issued.length - active;
  return (
    <ul aria-label="Підсумок" className="grid grid-cols-3 gap-4 max-[1000px]:grid-cols-1">
      <Tile
        title="Люди з доступом"
        figure={people.isPending ? 'loading' : people.data?.people.length}
        percent={100}
        gradient="sky"
        note={`${countText(owners, { one: 'Власник', few: 'Власники', many: 'Власників' })} · ${countText(everyone.length - owners, { one: 'Адмін', few: 'Адміни', many: 'Адмінів' })}`}
      />
      <Tile
        title="Токени Агентів"
        figure={tokens.isPending ? 'loading' : tokens.data === undefined ? undefined : active}
        percent={issued.length === 0 ? 0 : (active / issued.length) * 100}
        gradient="mint"
        note={revoked === 0 ? 'усі активні' : `${String(revoked)} відкликано`}
      />
      <Tile
        title="Акаунти читачів"
        figure={readers.isPending ? 'loading' : readers.data?.total}
        percent={100}
        gradient="peach"
        note="усього"
      />
    </ul>
  );
}

/** The round mark of a person: the first letter of the email. */
function Avatar({ email, owner }: { email: string; owner: boolean }) {
  return (
    <span
      aria-hidden
      className="grid size-8 flex-none place-items-center rounded-full text-[13px] font-bold text-white uppercase"
      style={{ background: cssGradient(owner ? 'violet' : 'sky', 135) }}
    >
      {email.charAt(0)}
    </span>
  );
}

function People({ self, confirm }: { self: string; confirm: Confirm }) {
  const people = useQuery({ queryKey: ['people'], queryFn: () => adminApi.people(), retry: false });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('admin');
  const invite = useAdminWrite(adminApi.invite, () => {
    setEmail('');
  });
  const changeRole = useAdminWrite(adminApi.setRole);
  const remove = useAdminWrite(adminApi.removePerson);

  function onInvite(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const invitee = email.trim();
    if (invitee === '') return;
    confirm({
      title: `Запросити ${invitee} як ${ROLE_LABELS[role]}а?`,
      confirm: 'Запросити',
      asksTotp: givesOwner(role),
      run: (reason, totp) =>
        invite.mutateAsync({
          email: invitee,
          role,
          reason,
          ...(givesOwner(role) ? { totp } : {}),
        }),
    });
  }

  return (
    <Block title="Люди і доступ" failed={people.isError}>
      <ul aria-label="Люди" aria-busy={people.isPending} className="flex flex-col gap-2">
        {people.isPending ? <RowsLoading /> : null}
        {(people.data?.people ?? []).map((person) => {
          const other: Role = person.role === 'owner' ? 'admin' : 'owner';
          return (
            <li key={person.email} className={rowClass}>
              <span className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                <Avatar email={person.email} owner={person.role === 'owner'} />
                <span className="min-w-0 break-words">
                  <span className="font-medium">{person.email}</span>{' '}
                  <span
                    className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${person.role === 'owner' ? 'bg-primary/10 text-primary' : 'bg-sunk text-muted-foreground'}`}
                  >
                    {ROLE_LABELS[person.role]}
                  </span>
                  {person.signedInYet ? (
                    ''
                  ) : (
                    <span className="ml-2 text-xs font-medium text-warn">ще не входили</span>
                  )}
                </span>
              </span>
              {person.email === self ? (
                <span className="text-xs text-subtle">це ви</span>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      confirm({
                        title: `Зробити ${person.email} ${ROLE_LABELS[other]}ом?`,
                        confirm: 'Змінити роль',
                        danger: true,
                        asksTotp: givesOwner(other),
                        run: (reason, totp) =>
                          changeRole.mutateAsync({
                            email: person.email,
                            role: other,
                            reason,
                            ...(givesOwner(other) ? { totp } : {}),
                          }),
                      });
                    }}
                  >
                    Зробити {ROLE_LABELS[other]}ом
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      confirm({
                        title: `Забрати доступ у ${person.email}?`,
                        confirm: 'Забрати доступ',
                        danger: true,
                        run: (reason) => remove.mutateAsync({ email: person.email, reason }),
                      });
                    }}
                  >
                    Забрати доступ
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <form onSubmit={onInvite} className="mt-auto flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
          Пошта
          <Input
            type="email"
            className="h-11 min-w-0"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Роль
          <select
            className={inputClass}
            value={role}
            onChange={(event) => {
              setRole(event.target.value === 'owner' ? 'owner' : 'admin');
            }}
          >
            <option value="admin">Адмін</option>
            <option value="owner">Власник</option>
          </select>
        </label>
        <Button type="submit" disabled={invite.isPending}>
          Запросити
        </Button>
      </form>
    </Block>
  );
}

function AgentTokens({ confirm }: { confirm: Confirm }) {
  const tokens = useQuery({
    queryKey: ['agent-tokens'],
    queryFn: () => adminApi.agentTokens(),
    retry: false,
  });
  const [name, setName] = useState('');
  // The one-time token lives here alone: once closed, only names render.
  const [issued, setIssued] = useState<{ name: string; token: string } | null>(null);
  const issue = useAdminWrite(adminApi.issueAgentToken, (output) => {
    setIssued(output);
    setName('');
  });
  const revoke = useAdminWrite(adminApi.revokeAgentToken);

  function onIssue(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const agent = name.trim();
    if (agent === '') return;
    confirm({
      title: `Видати токен Агенту ${agent}?`,
      confirm: 'Видати токен',
      run: (reason) => issue.mutateAsync({ name: agent, reason }),
    });
  }

  return (
    <Block title="Токени Агентів" note="запити за 7 днів" failed={tokens.isError}>
      {issued === null ? null : (
        <div role="status" className="flex flex-col gap-2 rounded-[14px] bg-sunk px-4 py-3 text-sm">
          <p>Токен Агента {issued.name}. Його видно лише зараз: скопіюйте і збережіть.</p>
          <code className="break-all font-mono">{issued.token}</code>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(issued.token);
              }}
            >
              Скопіювати
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setIssued(null);
              }}
            >
              Закрити
            </Button>
          </div>
        </div>
      )}
      <ul aria-label="Токени" aria-busy={tokens.isPending} className="flex flex-col gap-2">
        {tokens.isPending ? <RowsLoading rows={2} /> : null}
        {(tokens.data?.tokens ?? []).map((token) => (
          <li key={token.name} className={rowClass}>
            <span className="flex min-w-0 grow flex-col gap-0.5">
              <span className="font-mono text-[13px] break-all">{token.name}</span>
              <span className="text-[11.5px] text-subtle">
                видано {formatMoment(token.createdAt)}
                {token.revokedAt === null ? '' : ` · відкликано ${formatMoment(token.revokedAt)}`}
              </span>
            </span>
            <TokenSpark name={token.name} days={token.requestsPerDay} />
            {token.revokedAt === null ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  confirm({
                    title: `Відкликати токен Агента ${token.name}?`,
                    confirm: 'Відкликати',
                    danger: true,
                    run: (reason) => revoke.mutateAsync({ name: token.name, reason }),
                  });
                }}
              >
                Відкликати
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <form onSubmit={onIssue} className="mt-auto flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
          Назва Агента
          <Input
            className="h-11 min-w-0"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <Button type="submit" disabled={issue.isPending}>
          Видати токен
        </Button>
      </form>
    </Block>
  );
}

/** The API requests an Агент made a day at a time: a quiet Агент in gray. */
function TokenSpark({ name, days }: { name: string; days: readonly DayCount[] }) {
  const quiet = days.every(({ count: made }) => made === 0);
  return (
    <div
      role="img"
      aria-label={daysLabel(`Запити ${name} за 7 днів`, days)}
      className="w-28 shrink-0"
    >
      <SilkArea
        height={30}
        axis={false}
        rows={days.map(({ date, count: made }) => ({ label: dayMonth(date), count: made }))}
        series={[{ key: 'count', name: 'Запити', gradient: quiet ? 'gray' : 'peach', fill: false }]}
      />
    </div>
  );
}

/** Every reader Account, newest first, a page at a time and searched by email; each deleted with a reason. */
function ReaderAccounts({ confirm }: { confirm: Confirm }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleted, setDeleted] = useState<string | null>(null);
  const listed = useQuery({
    queryKey: ['reader-accounts', search, page],
    queryFn: () =>
      adminApi.listAccounts({
        ...(search === '' ? {} : { search }),
        ...(page === 1 ? {} : { page }),
      }),
    retry: false,
  });
  const remove = useAdminWrite(adminApi.deleteAccount);

  function onFind(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleted(null);
    setSearch(draft.trim());
    setPage(1);
  }

  const accounts = listed.data?.accounts ?? [];
  return (
    <Block title="Акаунти читачів" failed={listed.isError}>
      <div className="grid grid-cols-[minmax(260px,1fr)_minmax(0,2.2fr)] gap-[22px] max-[1000px]:grid-cols-1">
        {listed.data === undefined ? (
          listed.isPending ? (
            <Loading className="flex flex-col gap-3.5">
              <SkeletonBody shape="text" rows={3} />
              <SkeletonBody shape="bars" />
            </Loading>
          ) : (
            <div />
          )
        ) : (
          <div className="flex flex-col gap-3.5">
            <SignInMethods counts={listed.data.signInMethodCounts} />
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Нові акаунти за днями</span>
              <DayColumns
                title="Нові акаунти за днями"
                days={listed.data.signupsPerDay}
                height={90}
                labels
                accent={({ count: made }) => made > 0}
              />
            </div>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <form onSubmit={onFind} className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
              Пошта читача
              <Input
                type="search"
                className="h-11 min-w-0"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
              />
            </label>
            <Button type="submit" variant="secondary" className="h-11" disabled={listed.isFetching}>
              Знайти
            </Button>
          </form>
          {deleted === null ? null : (
            <p role="status" className="text-sm">
              Акаунт {deleted} видалено.
            </p>
          )}
          {listed.data?.total === 0 ? (
            <p className="text-sm text-muted-foreground">Не знайдено.</p>
          ) : null}
          {listed.isPending ? (
            <Loading>
              <SkeletonBody shape="table" rows={5} />
            </Loading>
          ) : null}
          {accounts.length === 0 ? null : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
                <thead className="text-xs text-subtle">
                  <tr>
                    <th className={headClass}>Пошта</th>
                    <th className={headClass}>Створено</th>
                    <th className={headClass}>Входи</th>
                    <th className={headClass}>
                      <span className="sr-only">Дії</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id}>
                      <td className={cellClass}>
                        <Link
                          to="/security/accounts/$accountId"
                          params={{ accountId: account.id }}
                          className="font-medium text-primary no-underline hover:underline"
                        >
                          {account.email}
                        </Link>
                      </td>
                      <td className={cellClass}>{formatMoment(account.createdAt)}</td>
                      <td className={cellClass}>{signInMethodsText(account.signInMethods)}</td>
                      <td className={`${cellClass} text-right`}>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            const target = account.email;
                            confirm({
                              title: `Видалити акаунт ${target} назавжди? Слова, прогрес і входи читача зникнуть.`,
                              confirm: 'Видалити акаунт',
                              danger: true,
                              run: async (reason) => {
                                await remove.mutateAsync({ email: target, reason });
                                setDeleted(target);
                                // The page's last Account gone, the page before is the last one left.
                                if (accounts.length === 1 && page > 1) setPage(page - 1);
                              },
                            });
                          }}
                        >
                          Видалити акаунт
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {listed.data === undefined || listed.data.total === 0 ? null : (
            <Pager
              label="Сторінки акаунтів"
              page={page}
              pageSize={ACCOUNTS_PAGE_SIZE}
              total={listed.data.total}
              onPage={setPage}
            />
          )}
        </div>
      </div>
    </Block>
  );
}

/**
 * The readers PostHog keeps by their Install id, newest last seen first, a
 * page at a time: each «Читач №» with the Install id's first 8 characters and
 * nothing that leads to an Account.
 */
function AnonymousReaders({
  supportCode,
  onFind,
}: {
  /** The Support code, as typed, that only its reader is listed by; empty for every reader. */
  readonly supportCode: string;
  readonly onFind: (supportCode: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState(supportCode);
  const listed = useQuery({
    queryKey: ['anonymous-readers', supportCode, page],
    queryFn: () =>
      adminApi.anonymousReaders({
        ...(supportCode === '' ? {} : { supportCode }),
        ...(page === 1 ? {} : { page }),
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onFind(draft.trim());
  }

  const readers = listed.data?.readers ?? [];
  return (
    <Block title="Анонімні читачі">
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
          Код підтримки
          <Input
            type="search"
            className="h-11 min-w-0 font-mono uppercase"
            placeholder="7F3K-92QD"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </label>
        <Button type="submit" variant="secondary" className="h-11" disabled={listed.isFetching}>
          Знайти
        </Button>
      </form>
      {listed.isError ? <p className="text-sm text-destructive">PostHog недоступний</p> : null}
      {listed.data?.total === 0 ? <p className="text-sm text-muted-foreground">{NO_DATA}</p> : null}
      {listed.isPending ? (
        <Loading>
          <SkeletonBody shape="table" rows={5} />
        </Loading>
      ) : null}
      {readers.length === 0 ? null : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
            <thead className="text-xs text-subtle">
              <tr>
                <th className={headClass}>Читач</th>
                <th className={headClass}>Код</th>
                <th className={headClass}>Видання</th>
                <th className={headClass}>Платформа</th>
                <th className={headClass}>Уперше</th>
                <th className={headClass}>Востаннє</th>
                <th className={headClass}>Відвідини</th>
                <th className={headClass}>Події</th>
              </tr>
            </thead>
            <tbody>
              {readers.map((reader) => (
                <tr key={reader.installId}>
                  <td className={`${cellClass} font-medium`}>
                    <Link
                      to="/security/readers/$installId"
                      params={{ installId: reader.installId }}
                      className="font-medium text-primary no-underline hover:underline"
                    >
                      Читач №{reader.installId.slice(0, 8)}
                    </Link>
                  </td>
                  <td className={`${cellClass} font-mono whitespace-nowrap`}>
                    {reader.supportCode}
                  </td>
                  <td className={cellClass}>{reader.editionIds.join(', ')}</td>
                  <td className={cellClass}>{platformName(reader.platform)}</td>
                  <td className={cellClass}>{formatMoment(reader.firstSeenAt)}</td>
                  <td className={cellClass}>{formatMoment(reader.lastSeenAt)}</td>
                  <td className={cellClass}>{reader.visits}</td>
                  <td className={cellClass}>{reader.events}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {listed.data === undefined || listed.data.total === 0 ? null : (
        <Pager
          label="Сторінки анонімних читачів"
          page={page}
          pageSize={ANONYMOUS_READERS_PAGE_SIZE}
          total={listed.data.total}
          onPage={setPage}
        />
      )}
    </Block>
  );
}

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
function FeedbackInbox({ onFindReader }: { readonly onFindReader: (code: string) => void }) {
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

type SignInMethodCounts = AdminApiOutputs['listAccounts']['signInMethodCounts'];

/** How many Accounts each Sign-in method reaches: a Sign-in code reaches every one. */
function SignInMethods({ counts }: { counts: SignInMethodCounts }) {
  const methods = [
    { name: 'Код з листа', value: counts.code, color: '#6A45E8' },
    { name: 'Apple', value: counts.apple, color: '#FF8A65' },
    { name: 'Google', value: counts.google, color: '#3B82F6' },
  ];
  return (
    <div
      role="img"
      aria-label={`Способи входу: ${methods.map(({ name, value }) => `${name} — ${String(value)}`).join(', ')}`}
      className="grid grid-cols-[120px_1fr] items-center gap-3.5"
    >
      <Donut size={120} slices={methods}>
        <span className="font-display text-[22px] font-bold">{counts.code}</span>
      </Donut>
      <span className="flex flex-col gap-2 text-xs font-medium">
        {methods.map(({ name, value }) => (
          <span key={name}>
            {name} · {value}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * Each sign-in limit of the public API by its name in Безпека. «IP‑адреси»
 * keeps a non-breaking hyphen, so a narrow row never wraps it at the hyphen.
 */
const SIGN_IN_LIMIT_LABELS: Readonly<Record<SignInLimit, string>> = {
  codeRequestsPerIp: 'Запити коду з однієї IP‑адреси',
  codesPerEmail: 'Коди на одну пошту за годину',
  codesPerEmailPerDay: 'Коди на одну пошту за день',
  codeChecksPerIp: 'Перевірки коду з однієї IP‑адреси',
  codeChecksPerEmailPerDay: 'Перевірки коду однієї пошти за день',
  googleSignInsPerIp: 'Входи через Google з однієї IP‑адреси',
  appleSignInsPerIp: 'Входи через Apple з однієї IP‑адреси',
};

/** Each other limit of the public API whose refusals Безпека counts, by its name. */
const COUNTER_LIMIT_LABELS: Readonly<Record<CounterLimit, string>> = {
  searchNotFoundPerIp: 'Ненайдені слова пошуку з однієї IP‑адреси',
};

const total = (days: readonly DayCount[]) => days.reduce((sum, { count }) => sum + count, 0);

/** The Sign-in codes sent by day and the refusals of each sign-in limit over the period: totals only. */
function SignInCounts() {
  const search = useSearch({ from: '__root__' });
  const period = search.period ?? DEFAULT_PERIOD;
  const counts = useQuery({
    queryKey: ['signInCounts', period],
    queryFn: () => adminApi.signInCounts({ period }),
    retry: false,
  });
  const refusals =
    counts.data === undefined
      ? undefined
      : [
          ...counts.data.refusals.map(({ limit, perDay }) => ({
            limit,
            label: SIGN_IN_LIMIT_LABELS[limit],
            count: total(perDay),
          })),
          ...COUNTER_LIMITS.map((limit) => ({
            limit,
            label: COUNTER_LIMIT_LABELS[limit],
            count: total(counts.data.counterRefusals[limit]),
          })),
        ];
  const empty =
    counts.data !== undefined &&
    total(counts.data.codesSent) === 0 &&
    (refusals ?? []).every(({ count }) => count === 0);
  return (
    <Block title="Входи й відмови" note={PERIOD_LABELS[period]} failed={counts.isError}>
      {counts.isPending ? <RowsLoading /> : null}
      {empty ? <p className="text-sm text-muted-foreground">Немає даних</p> : null}
      {counts.data === undefined || empty ? null : (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 max-[1000px]:grid-cols-1">
          <DayColumns
            title="Надіслані коди входу"
            days={counts.data.codesSent}
            height={120}
            labels={counts.data.codesSent.length <= 14}
            accent={(_, index) => index === counts.data.codesSent.length - 1}
          />
          <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
            <caption className="text-left text-xs text-subtle">Відмови за лімітами</caption>
            <tbody>
              {refusals?.map(({ limit, label, count }) => (
                <tr key={limit}>
                  <td className={cellClass}>{label}</td>
                  <td className={`${cellClass} text-right font-mono`}>{count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  );
}

const number = (value: number) => value.toLocaleString('uk-UA', { maximumFractionDigits: 2 });

function AlertThresholds({ confirm }: { confirm: Confirm }) {
  const thresholds = useQuery({
    queryKey: ['alert-thresholds'],
    queryFn: () => adminApi.alertThresholds(),
    retry: false,
  });
  const change = useAdminWrite(adminApi.setAlertThreshold);
  return (
    <section aria-label="Пороги сповіщень" className="flex flex-col gap-3.5">
      <h2 className="mt-2 font-display text-[22px] font-bold">Пороги сповіщень</h2>
      {thresholds.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити.
        </p>
      ) : null}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {thresholds.isPending
          ? [0, 1, 2, 3].map((index) => (
              <li
                key={index}
                aria-hidden
                className="silk-card flex flex-col gap-3 rounded-[22px] p-4"
              >
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-[42px] w-full rounded-[14px]" />
              </li>
            ))
          : null}
        {(thresholds.data?.thresholds ?? []).map((threshold) => (
          // Keyed by value too: a changed threshold starts its field afresh.
          <li key={`${threshold.key}-${String(threshold.value)}`} className="flex">
            <ThresholdForm threshold={threshold} confirm={confirm} change={change.mutateAsync} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How full each threshold's gauge is drawn: a share for percents, against twice its default otherwise. */
const GAUGES: Readonly<Record<AlertThresholdKey, { gradient: Gradient; percent: boolean }>> = {
  crashFree: { gradient: 'mint', percent: true },
  issueEvents: { gradient: 'sun', percent: false },
  apiErrors: { gradient: 'peach', percent: true },
  batchRecords: { gradient: 'violet', percent: false },
  activityDrop: { gradient: 'sky', percent: true },
};

function ThresholdForm({
  threshold,
  confirm,
  change,
}: {
  threshold: AlertThreshold;
  confirm: Confirm;
  change: (input: { key: AlertThresholdKey; value: number; reason: string }) => Promise<unknown>;
}) {
  const label = THRESHOLD_LABELS[threshold.key];
  const [draft, setDraft] = useState(String(threshold.value));
  const value = Number(draft.replace(',', '.'));
  const valid = draft.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100_000;

  function onChange(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || value === threshold.value) return;
    confirm({
      title: `Змінити поріг «${label}» з ${number(threshold.value)} на ${number(value)}?`,
      confirm: 'Змінити поріг',
      run: (reason) => change({ key: threshold.key, value, reason }),
    });
  }

  const gauge = GAUGES[threshold.key];
  const shown = valid ? value : threshold.value;
  const fill = gauge.percent ? shown : (shown / (threshold.default * 2)) * 100;
  const field = `threshold-${threshold.key}`;
  return (
    <form
      aria-label={`Поріг: ${label}`}
      onSubmit={onChange}
      className="silk-card silk-rise flex flex-1 flex-col gap-3 rounded-[28px] p-5 text-sm max-[760px]:rounded-[22px] max-[760px]:p-4"
    >
      <label htmlFor={field} className="min-h-10 font-semibold">
        {label}
      </label>
      <HalfGauge percent={fill} gradient={gauge.gradient}>
        {number(shown)}
      </HalfGauge>
      <div className="flex gap-2">
        <Input
          id={field}
          inputMode="decimal"
          className="h-11 min-w-0 w-full font-mono"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          className="h-11 flex-none"
          disabled={!valid || value === threshold.value}
        >
          Змінити поріг
        </Button>
      </div>
      <span className="text-xs text-subtle">Типово {number(threshold.default)}</span>
    </form>
  );
}

/** A cell of the log on one line, cut with an ellipsis; the whole text shows on hover. */
function LogCell({ text, className = '' }: { readonly text: string; readonly className?: string }) {
  return (
    <td title={text} className={`${logCellClass} ${className}`}>
      {text}
    </td>
  );
}

function ActionLog() {
  const { edition } = useSearch({ from: '__root__' });
  // The page belongs to the Edition it was chosen under: another Edition starts on page 1.
  const [chosen, setChosen] = useState({ edition, page: 1 });
  const page = chosen.edition === edition ? chosen.page : 1;
  const actions = useQuery({
    queryKey: ['actions', edition, page],
    queryFn: () =>
      adminApi.actions(edition === undefined ? { page } : { editionId: edition, page }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  return (
    <Block title="Журнал дій" note="дії за 14 днів" failed={actions.isError}>
      {actions.isPending ? (
        <Loading className="flex flex-col gap-2">
          <SkeletonBody shape="bars" />
          <SkeletonBody shape="table" rows={4} />
        </Loading>
      ) : null}
      {actions.data === undefined ? null : (
        <DayColumns
          title="Дії за 14 днів"
          days={actions.data.perDay}
          height={80}
          accent={(_, index) => index === actions.data.perDay.length - 1}
        />
      )}
      <div className="silk-scroll max-h-[520px] overflow-x-auto">
        <table className="w-full min-w-[860px] table-fixed border-separate border-spacing-y-1 text-left text-xs">
          <colgroup>
            <col className="w-[12%]" />
            <col className="w-[13%]" />
            <col className="w-[15%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead className="text-xs text-subtle">
            <tr>
              <th className={headClass}>Хто</th>
              <th className={headClass}>Коли</th>
              <th className={headClass}>Що</th>
              <th className={headClass}>Було</th>
              <th className={headClass}>Стало</th>
              <th className={headClass}>Причина</th>
            </tr>
          </thead>
          <tbody>
            {(actions.data?.actions ?? []).map((row, index) => {
              const change = changeOf(row.what, row.before, row.after);
              return (
                <tr key={`${row.at}-${String(index)}`}>
                  <LogCell text={authorOf(row.who)} />
                  <LogCell text={formatMoment(row.at)} className="tabular-nums" />
                  <LogCell text={whatOf(row.what)} />
                  <LogCell text={change.before} />
                  <LogCell text={change.after} />
                  <LogCell text={row.reason ?? '—'} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {actions.data !== undefined && (
        <Pager
          label="Сторінки журналу"
          page={page}
          pageSize={ACTION_PAGE_SIZE}
          total={actions.data.total}
          onPage={(next) => {
            setChosen({ edition, page: next });
          }}
        />
      )}
    </Block>
  );
}
