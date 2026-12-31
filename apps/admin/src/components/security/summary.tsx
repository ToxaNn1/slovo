import { useQuery } from '@tanstack/react-query';

import { adminApi } from '../../api';
import { countText } from '../../count';
import { type Gradient, Ring } from '../charts';
import { Skeleton } from '../ui/skeleton';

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
export function Summary() {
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
