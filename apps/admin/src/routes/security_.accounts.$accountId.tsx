import { adminApiContract, type AccountDetail } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { editionRecords, signInMethodsText, wordsText } from '../account-records';
import { adminApi } from '../api';
import { useAdminWrite } from '../components/admin-write';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Button } from '../components/ui/button';
import { DayArea, DonutLegend } from '../components/analytics-charts';
import { BarList } from '../components/bar-list';
import { Panel } from '../components/panel';
import { Chips, InnerBlock, LevelMeter, StatTile } from '../components/reader-tiles';
import { formatDay, formatMoment } from '../format';
import { FAILED_TEXT, refusalText } from '../refusal';
import { useSignedInAdmin } from '../session';
import { Loading, SkeletonCard } from '../components/ui/skeleton';

/** Today's local date `YYYY-MM-DD` in Europe/Kyiv, where the Streak's days turn. */
const kyivToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());

export const Route = createFileRoute('/security_/accounts/$accountId')({
  component: AccountPage,
});

/** What the Власник reads of a refused deletion. */
const refusalOf = (error: unknown): string =>
  refusalText(adminApiContract.deleteAccount, error, {
    CONFLICT: ({ refusal }) =>
      refusal === 'unknown' ? 'Цього акаунта вже немає: оновіть сторінку.' : FAILED_TEXT,
  });

/** A glass card of the design «Шовк», as Безпека draws its blocks. */
const CARD =
  'silk-card silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4';

/** One reader Account on its own page, read only, and deleted with a reason; a Власник only. */
function AccountPage() {
  const admin = useSignedInAdmin();
  if (admin?.role !== 'owner') {
    return <p className="text-sm text-muted-foreground">Безпека відкрита лише Власнику.</p>;
  }
  return <OwnerAccountPage />;
}

function OwnerAccountPage() {
  const { accountId } = Route.useParams();
  const opened = useQuery({
    queryKey: ['reader-account', accountId],
    queryFn: () => adminApi.getAccount({ accountId }),
    retry: false,
  });
  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/security"
        className="silk-card self-start rounded-[16px] px-4 py-2.5 text-[13px] font-semibold text-foreground no-underline hover:brightness-105"
      >
        ← Безпека
      </Link>
      {opened.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити.
        </p>
      ) : null}
      {opened.isPending ? (
        <Loading className="flex flex-col gap-4">
          <SkeletonCard shape="text" rows={4} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonCard shape="list" rows={3} />
            <SkeletonCard shape="list" rows={3} />
          </div>
        </Loading>
      ) : null}
      {opened.data === undefined ? null : opened.data.account === null ? (
        <p className="text-sm text-muted-foreground">Цього акаунта немає: його видалено.</p>
      ) : (
        <ReaderAccount account={opened.data.account} />
      )}
    </div>
  );
}

function ReaderAccount({ account }: { account: AccountDetail }) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const remove = useAdminWrite(adminApi.deleteAccount);
  return (
    <section aria-label="Акаунт читача" className="flex flex-col gap-4">
      <div className={`${CARD} flex-row flex-wrap items-start justify-between gap-4`}>
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">{account.email}</h2>
          <p className="text-[13px] text-muted-foreground">
            Створено {formatMoment(account.createdAt)}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {`Входи: ${signInMethodsText(account.signInMethods)}`}
          </p>
        </div>
        <Button
          size="sm"
          variant="danger"
          onClick={() => {
            setDeleting(true);
          }}
        >
          Видалити акаунт
        </Button>
      </div>
      <Sessions sessions={account.sessions} />
      {account.editions.length === 0 ? (
        <p className={`${CARD} text-sm text-muted-foreground`}>Немає даних синхронізації.</p>
      ) : (
        account.editions.map((edition) => (
          <EditionRecords key={edition.editionId} edition={edition} />
        ))
      )}
      {deleting ? (
        <ConfirmDialog
          title={`Видалити акаунт ${account.email} назавжди? Слова, прогрес і входи читача зникнуть.`}
          confirmLabel="Видалити акаунт"
          danger
          onConfirm={async (reason) => {
            await remove.mutateAsync({ email: account.email, reason });
            await navigate({ to: '/security' });
          }}
          onClose={() => {
            setDeleting(false);
          }}
          refusalText={refusalOf}
        />
      ) : null}
    </section>
  );
}

/** The Account's Sessions, newest first: when each began and was last used. */
function Sessions({ sessions }: { sessions: AccountDetail['sessions'] }) {
  return (
    <section aria-label="Сесії" className={CARD}>
      <h3 className="font-display text-base font-semibold">Сесії</h3>
      {sessions.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Немає активних сесій</p>
      ) : (
        <>
          <p className="text-[13px] text-muted-foreground">{`Усього: ${String(sessions.length)}`}</p>
          <ul className="flex flex-col gap-0.5 text-[13px]">
            {sessions.map(({ startedAt, lastUsedAt }, index) => (
              <li key={index}>
                {`Почалася ${formatMoment(startedAt)} · востаннє ${formatMoment(lastUsedAt)}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * An Edition's records of the Account: tiles of the reader's numbers, the
 * Words known as a donut, XP by day, the Games as bars, the Badges and the
 * Words as chips, then each block of text; its Edition card names its Badges
 * and voices.
 */
function EditionRecords({ edition }: { edition: AccountDetail['editions'][number] }) {
  const { editionId, records, entries } = edition;
  const card = useQuery({
    queryKey: ['edition-card', editionId],
    queryFn: () => adminApi.editionCard({ editionId }),
  });
  const { overview, blocks } = editionRecords(records, { entries, card: card.data }, kyivToday());
  const {
    streak,
    xp,
    known,
    unknown,
    favorites,
    collections,
    xpByDay,
    games,
    finished,
    bests,
    badges,
    moods,
  } = overview;
  const marked = known.length + unknown.length;
  const title = `Видання ${card.data?.displayName ?? editionId}`;
  return (
    <section aria-label={title} className={CARD}>
      <h3 className="font-display text-base font-semibold">{title}</h3>
      <div
        role="region"
        aria-label="Підсумок"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
      >
        <StatTile label="Серія" value={`${String(streak.days)} дн.`} gradient="peach">
          <span className="text-xs text-subtle">{`Найкраща: ${String(streak.best)} дн.`}</span>
        </StatTile>
        <StatTile label="XP" value={xp === undefined ? '—' : String(xp.total)} gradient="violet">
          {xp === undefined ? (
            <span className="text-xs text-subtle">Немає даних</span>
          ) : xp.level === undefined ? null : (
            <>
              {/* Wraps whole words on a narrow tile, never cut: the level, then its name. */}
              <span className="flex flex-wrap gap-x-1 text-xs text-subtle">
                <span className="whitespace-nowrap">{`Рівень ${String(xp.level.level)} ·`}</span>
                <span className="whitespace-nowrap">{xp.level.name}</span>
              </span>
              <LevelMeter {...xp.level} />
            </>
          )}
        </StatTile>
        <StatTile label="Активні дні" value={String(overview.activeDays)} gradient="mint" />
        <StatTile label="Обране" value={String(favorites.length)} gradient="rose" />
        <StatTile label="Добірки" value={String(collections.length)} gradient="sky" />
      </div>
      {marked === 0 && xpByDay.length === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {marked === 0 ? null : (
            <Panel
              tone="inner"
              label="Знаю / Не знаю"
              meta={
                <span className="font-display text-lg font-semibold tabular-nums">
                  {`${String(Math.round((known.length / marked) * 100))} %`}
                </span>
              }
              note="Частка слів, які читач позначив «Знаю»"
            >
              <DonutLegend
                rows={[
                  { key: 'Знаю', count: known.length },
                  { key: 'Не знаю', count: unknown.length },
                ]}
                palette={['mint', 'peach']}
              />
            </Panel>
          )}
          {xpByDay.length === 0 ? null : (
            <Panel tone="inner" label="XP за днями" meta="30 днів">
              <DayArea rows={xpByDay} gradient="violet" height={150} />
            </Panel>
          )}
        </div>
      )}
      {games.length === 0 && bests.length === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-2">
          {games.length === 0 ? null : (
            <BarList
              tone="inner"
              label="Ігри"
              meta={`Завершено: ${String(finished)}`}
              rows={games.map(({ mode, right }) => ({ key: mode, count: right }))}
              detail={(mode) => {
                const answered = games.find((game) => game.mode === mode)?.answered ?? 0;
                return `правильно з ${String(answered)} відповідей`;
              }}
              gradient="sky"
            />
          )}
          {bests.length === 0 ? null : (
            <BarList
              tone="inner"
              label="Найкраще в грі"
              meta="правильних поспіль"
              rows={bests}
              gradient="sun"
            />
          )}
        </div>
      )}
      {badges.length === 0 ? null : (
        <InnerBlock title="Відзнаки" count={badges.length}>
          <Chips
            tone="primary"
            items={badges.map(({ name, date }) => `${name} · ${formatDay(date)}`)}
          />
        </InnerBlock>
      )}
      {known.length + unknown.length + favorites.length === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-3">
          {known.length === 0 ? null : (
            <InnerBlock title="Знаю" count={known.length}>
              <Chips tone="ok" items={known} />
            </InnerBlock>
          )}
          {unknown.length === 0 ? null : (
            <InnerBlock title="Не знаю" count={unknown.length}>
              <Chips tone="warn" items={unknown} />
            </InnerBlock>
          )}
          {favorites.length === 0 ? null : (
            <InnerBlock title="Обране" count={favorites.length}>
              <Chips tone="primary" items={favorites} />
            </InnerBlock>
          )}
        </div>
      )}
      {collections.length === 0 ? null : (
        <InnerBlock title="Добірки" count={collections.length}>
          <div className="grid gap-3 sm:grid-cols-2">
            {collections.map(({ name, words }, index) => (
              <section
                key={index}
                aria-label={name}
                className="flex min-w-0 flex-col gap-2 rounded-[18px] bg-sunk/60 p-3.5"
              >
                <h5 className="flex items-baseline justify-between gap-2 text-[13px] font-semibold">
                  <span className="truncate">{name}</span>
                  <span className="flex-none text-xs font-medium text-muted-foreground">
                    {wordsText(words.length)}
                  </span>
                </h5>
                {words.length === 0 ? null : <Chips items={words} />}
              </section>
            ))}
          </div>
        </InnerBlock>
      )}
      {moods.length === 0 ? null : (
        <BarList tone="inner" label="Настрої" rows={moods} gradient="rose" />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {blocks.map(({ title, lines }) => (
          <InnerBlock key={title} title={title}>
            <ul className="flex flex-col gap-1 text-[13px]">
              {lines.map((line, index) => (
                <li key={index} className="break-words">
                  {line}
                </li>
              ))}
            </ul>
          </InnerBlock>
        ))}
      </div>
    </section>
  );
}
