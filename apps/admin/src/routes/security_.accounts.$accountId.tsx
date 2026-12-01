import { AccessRefusalSchema, type AccountDetail } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { recordsBlocks, signInMethodsText } from '../account-records';
import { adminApi } from '../api';
import { useAdminWrite } from '../components/admin-write';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Button } from '../components/ui/button';
import { formatMoment } from '../format';
import { refusalData, useSignedInAdmin } from '../session';
import { Loading, SkeletonCard } from '../components/ui/skeleton';

/** Today's local date `YYYY-MM-DD` in Europe/Kyiv, where the Streak's days turn. */
const kyivToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());

export const Route = createFileRoute('/security_/accounts/$accountId')({
  component: AccountPage,
});

/** What the Власник reads of a refused deletion. */
function refusalOf(error: unknown): string {
  return AccessRefusalSchema.safeParse(refusalData(error)).data?.refusal === 'unknown'
    ? 'Цього акаунта вже немає: оновіть сторінку.'
    : 'Не вдалося. Спробуйте ще раз.';
}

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

/** An Edition's records of the Account, each block a kind; its Edition card names its Badges and voices. */
function EditionRecords({ edition }: { edition: AccountDetail['editions'][number] }) {
  const { editionId, records, entries } = edition;
  const card = useQuery({
    queryKey: ['edition-card', editionId],
    queryFn: () => adminApi.editionCard({ editionId }),
  });
  return (
    <section aria-label={`Видання ${editionId}`} className={CARD}>
      <h3 className="font-display text-base font-semibold">Видання {editionId}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {recordsBlocks(records, { entries, card: card.data }, kyivToday()).map(
          ({ title, lines }) => (
            <section
              key={title}
              aria-label={title}
              className="flex min-w-0 flex-col gap-2 rounded-[22px] bg-row p-[18px]"
            >
              <h4 className="text-sm font-semibold">{title}</h4>
              <ul className="flex flex-col gap-0.5 text-[13px]">
                {lines.map((line, index) => (
                  <li key={index} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}
      </div>
    </section>
  );
}
