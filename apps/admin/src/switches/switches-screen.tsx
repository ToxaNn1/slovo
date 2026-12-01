import type { FeatureSwitch, FeatureSwitchGroup } from '@slovo/contracts';
import type { AdminEdition } from '@slovo/contracts/admin-api';
import { Outlet, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { adminApi } from '../api';
import { Donut, Segments } from '../components/charts';
import { ConfirmDialog } from '../components/confirm-dialog';
import { Button } from '../components/ui/button';
import { MinimumsEditor } from './rule-editor';
import {
  cellOf,
  cellText,
  summaryText,
  switchRefusalText,
  targetedText,
  withEveryone,
  type Cell,
} from './switch-state';
import { GROUPED_FEATURES, SWITCH_GROUPS } from './switch-groups';
import { useSwitches } from './switches-data';
import { SWITCH_TEXTS } from './switch-texts';
import { Skeleton } from '../components/ui/skeleton';

/**
 * Свічі: the matrix, the Rules of one feature and the Kill switch, as three
 * tabs in the hero. A phone opens only the Kill switch, from its bottom tabs.
 */
export function SwitchesScreen() {
  const { failed } = useSwitches();
  return (
    <section aria-label="Свічі" className="flex flex-1 flex-col gap-6">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити свічі.
        </p>
      ) : null}
      <Outlet />
    </section>
  );
}

/** A matrix switch waiting for its confirmation. */
interface Toggle {
  readonly feature: FeatureSwitch;
  readonly edition: AdminEdition;
  readonly on: boolean;
}

/**
 * Feature Switch: every feature against the Editions, a switch per cell and,
 * with one Edition picked, its Rules and force-update minimums.
 */
export function SwitchesMatrix() {
  const {
    editions,
    editionsLoaded,
    failed,
    loaded,
    ready,
    picked,
    pickedAnswer,
    answerOf,
    refetch,
  } = useSwitches();
  // Still reading: no failure, and the Editions or a switches answer on the way.
  const loading = !failed && (!editionsLoaded || (editions.length > 0 && !ready));
  const navigate = useNavigate();
  const [pending, setPending] = useState<Toggle>();
  // The cells are read at the moment of the render: a schedule holds by it.
  const now = new Date();
  const columns =
    picked === undefined ? loaded : loaded.filter(({ edition }) => edition === picked);

  const write = async (reason: string) => {
    if (pending === undefined) return;
    const answer = answerOf(pending.edition);
    if (answer === undefined) return;
    await adminApi.setRules({
      editionId: pending.edition.id,
      feature: pending.feature,
      rules: withEveryone(answer, pending.feature, pending.on, new Date()),
      reason,
    });
    await refetch();
  };

  return (
    <>
      {ready && editions.length > 0 ? (
        <Summary
          tones={GROUPED_FEATURES.map(({ group, features }) => ({
            group,
            tones: features.map((feature) =>
              toneOf(columns.map(({ answer }) => cellOf(answer, feature, now))),
            ),
          }))}
        />
      ) : null}

      {picked === undefined ? (
        <p className="text-sm text-muted-foreground">
          Оберіть одну Edition, щоб змінити правила або мінімальні версії.
        </p>
      ) : null}

      <div className="silk-card overflow-x-auto rounded-[28px] max-[760px]:rounded-[22px]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-subtle">
              <th scope="col" className="px-5 py-3.5 text-left font-medium">
                Feature Switch
              </th>
              {picked === undefined ? (
                <th scope="col" className="px-2.5 py-3 text-center font-semibold">
                  Усі Editions
                </th>
              ) : null}
              {columns.map(({ edition }) => (
                <th key={edition.id} scope="col" className="px-2.5 py-3 text-center font-normal">
                  {edition.displayName}
                </th>
              ))}
            </tr>
          </thead>
          {loading ? (
            <tbody aria-busy="true">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <tr key={index} aria-hidden>
                  <td colSpan={columns.length + 2} className="px-5 py-2">
                    <Skeleton className="h-9 w-full rounded-[12px]" />
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null}
          {!ready || editions.length === 0
            ? null
            : GROUPED_FEATURES.map(({ group, features }) => (
                <tbody key={group}>
                  <tr className="border-b border-border bg-sunk">
                    <th
                      scope="colgroup"
                      colSpan={columns.length + (picked === undefined ? 2 : 1)}
                      className="px-5 py-2.5 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                    >
                      {`${SWITCH_GROUPS[group]} · ${String(features.length)}`}
                    </th>
                  </tr>
                  {features.map((feature) => {
                    const cells = columns.map(({ edition, answer }) => ({
                      edition,
                      cell: cellOf(answer, feature, now),
                    }));
                    return (
                      <tr key={feature} className="border-b border-border last:border-0">
                        <th scope="row" className="px-5 py-3 text-left font-normal">
                          <span className="block font-semibold">{SWITCH_TEXTS[feature].name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {SWITCH_TEXTS[feature].line}
                          </span>{' '}
                          <span className="block font-mono text-[11px] text-subtle">{feature}</span>
                        </th>
                        {picked === undefined ? (
                          <td className="px-2.5 py-2">
                            <SummaryPill cells={cells.map(({ cell }) => cell)} />
                          </td>
                        ) : null}
                        {cells.map(({ edition, cell }) => (
                          <td key={edition.id} className="px-2.5 py-2">
                            <CellView
                              feature={feature}
                              edition={edition}
                              cell={cell}
                              exact={picked !== undefined}
                              onToggle={(on) => {
                                setPending({ feature, edition, on });
                              }}
                              onRules={() => {
                                void navigate({
                                  to: '/switches/rule',
                                  search: (previous) => ({ ...previous, feature }),
                                });
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
        </table>
      </div>
      <span className="px-1 text-xs text-subtle">
        Клік по клітинці Edition перемикає свіч після підтвердження з причиною. «Недоступно» — у
        Edition немає контенту для функції, керування немає.
      </span>

      {picked !== undefined && pickedAnswer !== undefined ? (
        <MinimumsEditor edition={picked} minimums={pickedAnswer.minimums} onSaved={refetch} />
      ) : null}

      {pending === undefined ? null : (
        <ConfirmDialog
          title={`${pending.feature}: ${pending.on ? 'увімкнути' : 'вимкнути'} для всіх у ${pending.edition.displayName}`}
          onConfirm={write}
          onClose={() => {
            setPending(undefined);
          }}
          refusalText={switchRefusalText}
        >
          <p className="text-sm text-muted-foreground">
            Правила, що цілять у частину читачів, лишаються й вирішують першими.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** A feature in one Edition: its state and switch, or text only when the Edition hasn't got it. */
function CellView({
  feature,
  edition,
  cell,
  exact,
  onToggle,
  onRules,
}: {
  readonly feature: FeatureSwitch;
  readonly edition: AdminEdition;
  readonly cell: Cell;
  /** One Edition picked: the exact state and its Rules. */
  readonly exact: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onRules: () => void;
}) {
  if (cell.kind === 'unavailable')
    return (
      <div className={CELL}>
        <span aria-hidden className={RULES_SLOT} />
        <span className={`${pillClass('unavailable')} min-w-[7.5rem]`}>недоступно</span>
      </div>
    );
  const targeted = targetedText(cell.targeted);
  return (
    <div className={CELL}>
      {/* Its own slot, empty without Rules, so every switch stands in one column. */}
      <span className={RULES_SLOT}>{targeted}</span>
      <button
        type="button"
        role="switch"
        aria-checked={cell.on}
        aria-label={`${feature} у ${edition.displayName}`}
        className={`${switchClass(cell.on)} cursor-pointer focus-visible:outline-2 focus-visible:outline-ring`}
        onClick={() => {
          onToggle(!cell.on);
        }}
      >
        {exact ? cellText(cell) : cell.on ? 'увімкнено' : 'вимкнено'}
        <span
          aria-hidden
          className={`size-7 flex-none rounded-full bg-white ${cell.on ? 'shadow-[0_2px_6px_rgb(6_78_59/0.3)]' : 'border border-border'}`}
        />
      </button>
      {exact ? (
        <Button variant="ghost" size="sm" onClick={onRules}>
          Правила
        </Button>
      ) : null}
    </div>
  );
}

/** A cell: the count of targeted Rules in a fixed slot, then the switch. */
const CELL = 'flex items-center justify-center gap-2';
const RULES_SLOT =
  'w-[4.5rem] flex-none text-right text-xs whitespace-nowrap text-muted-foreground';

type PillTone = 'on' | 'off' | 'unavailable';

/** A state as the design draws it: a soft green pill on, an outlined one off, a sunk one unavailable. */
function pillClass(tone: PillTone): string {
  const look = {
    on: 'border-transparent bg-ok-soft text-ok',
    off: 'border-border-strong bg-surface-solid text-foreground',
    unavailable: 'border-transparent bg-sunk text-subtle',
  }[tone];
  return `inline-flex min-h-[30px] items-center justify-center rounded-full border px-3 py-1 text-center text-xs font-semibold whitespace-nowrap ${look}`;
}

/** An Edition's switch: a pill with its knob, filled green while on. */
function switchClass(on: boolean): string {
  const look = on
    ? 'border-transparent text-white shadow-[0_8px_18px_rgb(20_184_166/0.3)] [background:linear-gradient(90deg,#6EE7B7,#14B8A6)]'
    : 'border-border-strong bg-surface-solid text-foreground';
  return `inline-flex min-h-9 min-w-[7.5rem] items-center justify-between gap-2.5 rounded-full border py-1 pr-1 pl-3 text-xs font-semibold whitespace-nowrap ${look}`;
}

/** The state over every Edition: on when any Edition that has it has it on. */
function toneOf(cells: readonly Cell[]): PillTone {
  const available = cells.filter((cell) => cell.kind === 'available');
  if (available.length === 0) return 'unavailable';
  return available.some((cell) => cell.on) ? 'on' : 'off';
}

function SummaryPill({ cells }: { readonly cells: readonly Cell[] }) {
  return (
    <span className="flex justify-center">
      <span className={pillClass(toneOf(cells))}>{summaryText(cells)}</span>
    </span>
  );
}

/** At most this many segments draw a group; a larger group scales into them. */
const MOST_SEGMENTS = 13;

/**
 * The state of every Feature Switch over the Editions shown, as a donut, and
 * how many are on in each group.
 */
function Summary({
  tones,
}: {
  readonly tones: readonly {
    readonly group: FeatureSwitchGroup;
    readonly tones: readonly PillTone[];
  }[];
}) {
  const all = tones.flatMap((group) => group.tones);
  const count = (tone: PillTone) => all.filter((each) => each === tone).length;
  const [on, off, unavailable] = [count('on'), count('off'), count('unavailable')];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-[18px] max-[1100px]:grid-cols-1">
      <section
        aria-label="Стан усіх свічів"
        className="silk-deep silk-rise flex flex-col gap-3.5 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4"
      >
        <h2 className="font-display text-base font-semibold">Стан усіх свічів</h2>
        <div aria-hidden className="flex justify-center">
          <Donut
            size={140}
            slices={[
              { name: 'on', value: on, color: '#D1FAE5' },
              { name: 'off', value: off, color: '#FF8A65' },
              { name: 'unavailable', value: unavailable, color: 'rgb(255 255 255 / 0.3)' },
            ]}
          >
            <span className="flex flex-col">
              <span className="font-display text-[34px] leading-none font-bold">{all.length}</span>
              <span className="text-xs text-[#e4deff]">свічі</span>
            </span>
          </Donut>
        </div>
        <p className="flex flex-wrap justify-center gap-x-3.5 gap-y-1 text-xs font-semibold">
          <span>увімкнено · {on}</span>
          <span>вимкнено · {off}</span>
          <span>недоступно · {unavailable}</span>
        </p>
      </section>
      <section
        aria-label="За групами"
        className="silk-card silk-rise flex flex-col gap-3.5 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4"
      >
        <div className="flex items-baseline justify-between gap-2.5">
          <h2 className="font-display text-base font-semibold">За групами</h2>
          <span className="font-mono text-[11px] text-subtle">увімкнено / усього</span>
        </div>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-x-5 gap-y-3.5">
          {tones.map(({ group, tones: groupTones }) => {
            const lit = groupTones.filter((tone) => tone === 'on').length;
            const of = Math.min(groupTones.length, MOST_SEGMENTS);
            return (
              <li key={group} className="flex flex-col gap-1.5">
                <span className="flex justify-between gap-2.5 text-[13px] font-medium">
                  <span className="truncate">{SWITCH_GROUPS[group]}</span>
                  <span className="flex-none font-mono text-xs text-muted-foreground">
                    {`${String(lit)} / ${String(groupTones.length)}`}
                  </span>
                </span>
                <Segments
                  on={Math.round((lit / groupTones.length) * of)}
                  of={of}
                  gradient={lit === groupTones.length ? 'mint' : 'spectrum'}
                />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
