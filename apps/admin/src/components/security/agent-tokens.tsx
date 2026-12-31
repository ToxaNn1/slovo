import { useQuery } from '@tanstack/react-query';
import { type SubmitEvent, useState } from 'react';

import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { useAdminWrite } from '../admin-write';
import { SilkArea } from '../charts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Block, rowClass, RowsLoading } from './block';
import { type DayCount, dayMonth, daysLabel } from './day-columns';
import type { Confirm } from './security-write';

export function AgentTokens({ confirm }: { confirm: Confirm }) {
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
