import type { AdminApiOutputs, AnalyticsOnboardingChoices } from '@slovo/contracts/admin-api';

type EditionCard = AdminApiOutputs['editionCard'];

import { settingName, settingValueName, stepName } from '../onboarding-names';
import { BarList } from './bar-list';
import { cssGradient } from './charts';
import { NO_DATA, NoData } from './no-data';
import { Panel } from './panel';

const plural = new Intl.PluralRules('uk-UA');

/** «1 відповідь», «2 відповіді», «5 відповідей». */
function answersText(count: number): string {
  const form = plural.select(count);
  const word = form === 'one' ? 'відповідь' : form === 'few' ? 'відповіді' : 'відповідей';
  return `${String(count)} ${word}`;
}

/** A key none names, as it came, muted in code type. */
const Raw = ({ text }: { readonly text: string }) => (
  <span className="truncate font-mono text-xs text-muted-foreground">{text}</span>
);

/**
 * The readers at each onboarding step in the order of the steps, the share
 * lost at each, and how many finished, the share of them who skipped.
 */
export function OnboardingFunnel({
  funnel,
  className,
}: {
  readonly funnel: AnalyticsOnboardingChoices['funnel'];
  readonly className: string;
}) {
  const lost = new Map((funnel?.steps ?? []).map(({ step, lostPercent }) => [step, lostPercent]));
  return (
    <BarList
      label="Воронка онбордингу"
      meta="читачі"
      className={className}
      rows={(funnel?.steps ?? []).map(({ step, readers }) => ({ key: step, count: readers }))}
      keyLabel={stepName}
      detail={(step) => {
        const percent = lost.get(step);
        return percent === null || percent === undefined
          ? undefined
          : `втратили ${String(percent)} %`;
      }}
      note={
        funnel === null
          ? undefined
          : `Завершили ${String(funnel.finished)} · пропуском ${String(funnel.skippedPercent)} % тих, хто почав`
      }
    />
  );
}

/** The values chosen for each of the seven settings and how many times, each named as the app does. */
export function SettingChoices({
  settings,
  cards,
  className,
}: {
  readonly settings: AnalyticsOnboardingChoices['settings'];
  readonly cards: readonly EditionCard[];
  readonly className: string;
}) {
  const empty = settings.every(({ values }) => values.length === 0);
  return (
    <Panel label="Вибір у налаштуваннях" meta="разів" className={className}>
      {empty ? (
        <NoData />
      ) : (
        <div className="flex flex-col gap-4">
          {settings.map(({ setting, values }) => {
            const name = settingName(setting) ?? setting;
            return (
              <div key={setting} className="flex flex-col gap-1.5">
                <h3 className="text-[13px] font-semibold">{name}</h3>
                <ul aria-label={name} className="flex flex-col gap-1">
                  {values.length === 0 ? (
                    <li className="text-xs text-subtle">{NO_DATA}</li>
                  ) : (
                    values.map(({ key, count }) => {
                      const value = settingValueName(setting, key, cards);
                      return (
                        <li key={key} className="flex justify-between gap-2.5 text-[13px]">
                          {value === undefined ? (
                            <Raw text={key} />
                          ) : (
                            <span className="truncate">{value}</span>
                          )}
                          <span className="flex-none font-mono text-xs text-muted-foreground tabular-nums">
                            {count}
                          </span>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

/** The readers of each score from 0 to 10 as columns, and the NPS. */
export function NpsScores({
  nps,
  className,
}: {
  readonly nps: AnalyticsOnboardingChoices['nps'];
  readonly className: string;
}) {
  if (nps === null) {
    return (
      <Panel label="NPS" className={className}>
        <NoData />
      </Panel>
    );
  }
  const largest = Math.max(1, ...nps.scores.map(({ count }) => count));
  return (
    <Panel label="NPS" meta={answersText(nps.answers)} className={className}>
      <p className="font-display text-[28px] font-bold tracking-[-0.02em]">NPS {nps.score}</p>
      <ul aria-label="Оцінки" className="mt-3 grid grid-cols-11 items-end gap-1">
        {nps.scores.map(({ key, count }) => (
          <li key={key} className="flex flex-col items-center gap-1">
            <span aria-hidden className="flex h-20 w-full items-end">
              <span
                className="block w-full rounded-t-md"
                style={{
                  height: `${String(count === 0 ? 0 : Math.max(4, (count / largest) * 100))}%`,
                  background: cssGradient('spectrum', 0),
                }}
              />
            </span>
            <span className="font-mono text-[11px] text-subtle">{key}</span>
            <span className="font-mono text-[11px] tabular-nums">{count}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
