import { useQuery } from '@tanstack/react-query';
import { type SubmitEvent, useState } from 'react';

import { ROLE_LABELS } from '../../action-texts';
import { adminApi } from '../../api';
import { useAdminWrite } from '../admin-write';
import { cssGradient } from '../charts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Block, inputClass, rowClass, RowsLoading } from './block';
import type { Confirm } from './security-write';

type Role = 'owner' | 'admin';

/** Giving the role Власник takes a fresh TOTP of the caller; any other role takes none. */
const givesOwner = (role: Role) => role === 'owner';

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

export function People({ self, confirm }: { self: string; confirm: Confirm }) {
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
