import type { AnalyticsPickChoices, SuspectDistractor } from '@slovo/contracts/admin-api';
import { Link } from '@tanstack/react-router';

import { countText } from '../count';
import { NoData } from './no-data';
import { Panel } from './panel';

/**
 * «Вибір відповіді» (ticket #2698): each mode's pick Rounds and the share
 * answered right, then the wrong options the players' choices mark, each with
 * a link to the editor of the Entry asked, where the owner drops the option
 * from its Distractor pool.
 */
export function PickChoices({
  choices,
  name,
}: {
  readonly choices: AnalyticsPickChoices;
  /** A mode's name as the Editions give it, else its id. */
  readonly name: (mode: string) => string;
}) {
  return (
    <section aria-label="Вибір відповіді" className="col-span-12 flex flex-col gap-[18px]">
      <Panel label="Вибір відповіді" meta="раунди з варіантами">
        {choices.modes.length === 0 ? (
          <NoData />
        ) : (
          <ul aria-label="Режими" className="flex flex-col gap-1.5 text-[13px] font-medium">
            {choices.modes.map(({ mode, rounds, rightPercent }) => (
              <li key={mode} className="flex justify-between gap-2.5 tabular-nums">
                <span className="min-w-0 truncate">{name(mode)}</span>
                <span className="shrink-0 text-muted-foreground">
                  {`${countText(rounds, { one: 'раунд', few: 'раунди', many: 'раундів' })} · правильно ${String(rightPercent)} %`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <div className="grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5">
        <Suspects
          label="Схоже, теж правильні"
          note="Хибний варіант обирали частіше за правильний, у раунді щонайменше 20 показів"
          rows={choices.likelyRight}
          name={name}
        />
        <Suspects
          label="Не працюють"
          note="Хибний варіант обирали рідше ніж у 5 % з щонайменше 50 показів"
          rows={choices.notWorking}
          name={name}
        />
      </div>
    </section>
  );
}

function Suspects({
  label,
  note,
  rows,
  name,
}: {
  readonly label: string;
  readonly note: string;
  readonly rows: readonly SuspectDistractor[];
  readonly name: (mode: string) => string;
}) {
  return (
    <Panel
      label={label}
      meta="показів · обрали"
      note={note}
      className="col-span-12 min-[1100px]:col-span-6"
    >
      {rows.length === 0 ? (
        <NoData />
      ) : (
        <ul aria-label={label} className="flex flex-col gap-3">
          {rows.map((row) => (
            <li
              key={`${row.editionId} ${row.mode} ${row.entryId} ${row.option}`}
              className="flex flex-col gap-0.5 text-[13px]"
            >
              <span className="flex justify-between gap-2.5">
                <EntryLink row={row} />
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {`${String(row.shows)} · ${String(row.picks)}`}
                </span>
              </span>
              <span className="break-words">
                {row.optionText ?? <span className="font-mono">{row.option}</span>}
              </span>
              <span className="text-[11px] text-subtle">
                {`${name(row.mode)} · раунд показали ${String(row.rounds)} · правильний обрали ${String(row.rightPicks)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The Entry asked, linked to its editor; an Entry no longer live by its id, unlinked. */
function EntryLink({ row }: { readonly row: SuspectDistractor }) {
  if (row.entryKind === null) {
    return <span className="min-w-0 truncate font-mono text-muted-foreground">{row.entryId}</span>;
  }
  return (
    <Link
      to="/content"
      search={(previous) => ({
        ...previous,
        edition: row.editionId,
        kind: row.entryKind ?? undefined,
        record: row.entryId,
      })}
      className="min-w-0 truncate font-medium underline-offset-2 hover:underline"
    >
      {row.entryLabel ?? row.entryId}
    </Link>
  );
}
