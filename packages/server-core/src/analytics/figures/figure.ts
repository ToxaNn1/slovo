import type { AnalyticsEventName } from '@slovo/contracts';

import type {
  AnalyticsKey,
  AnalyticsPeriod,
  AnalyticsQuestion,
  AnalyticsRow,
  AnalyticsSpecialQuestion,
  Clock,
} from '../../ports';
import { allByName } from '../by-name';

/** What a figure asks PostHog, over the scope its tab is read in. */
export type FigureAsk =
  (AnalyticsQuestion & { readonly figure: string }) | AnalyticsSpecialQuestion;

type Rows = readonly AnalyticsRow[];

/** What a fold may need beside the rows. */
export interface FigureContext {
  readonly period: AnalyticsPeriod;
  readonly clock: Clock;
}

/** Reads the rows of an ask; the figures of a tab that ask the same share one read. */
export type AskRows = (ask: FigureAsk) => Promise<Rows>;

/**
 * One figure of the admin's Аналітика: what it asks and how the answer folds
 * into the contract's shape, declared together by `figure` or `figureOf`.
 */
export type Figure<Value> = (rows: AskRows, context: FigureContext) => Promise<Value>;

/** A figure of one read. */
export const figure =
  <Value>(ask: FigureAsk, fold: (rows: Rows, context: FigureContext) => Value): Figure<Value> =>
  async (rows, context) =>
    fold(await rows(ask), context);

/** A figure of several reads, each under the name its fold takes it by. */
export const figureOf =
  <Name extends string, Value>(
    asks: Readonly<Record<Name, FigureAsk>>,
    fold: (rows: Readonly<Record<Name, Rows>>, context: FigureContext) => Value,
  ): Figure<Value> =>
  async (rows, context) =>
    fold(await allByName<Record<Name, Rows>>(asks, (name) => rows(asks[name])), context);

/** A PostHog tab's answer as the contract gives it, before the time it was read. */
export type Tab<Answer extends { readonly fetchedAt: string }> = Omit<Answer, 'fetchedAt'>;

/** The figures of a tab, each under the contract's name of it. */
export type TabFigures<Answer> = { readonly [Name in keyof Answer]: Figure<Answer[Name]> };

/** Asks every figure of a tab at once and answers each by its name. */
export const answerTab = <Answer extends object>(
  figures: TabFigures<Answer>,
  rows: AskRows,
  context: FigureContext,
): Promise<Answer> => allByName<Answer>(figures, (name) => figures[name](rows, context));

/** The ask of a figure of the events of one name on each day. */
export const eventsByDay = (figure: string, event: AnalyticsEventName) =>
  ({ figure, kind: 'eventsByDay', event, count: 'events' }) as const;

/** The ask of a figure of the events of one name per key. */
export const eventsBy = (figure: string, event: AnalyticsEventName, by: AnalyticsKey) =>
  ({ figure, kind: 'eventsBy', event, by, count: 'events' }) as const;

/** The ask of a figure of the readers, by PostHog's person, of the events of one name per key. */
export const readersBy = (figure: string, event: AnalyticsEventName, by: AnalyticsKey) =>
  ({ figure, kind: 'eventsBy', event, by, count: 'readers' }) as const;
