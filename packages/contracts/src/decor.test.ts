import { describe, expect, it } from 'vitest';

import { EditionDecorSchema, HolidayRuleSchema, SplashDecorSchema } from './decor';
import { issuesOf, repoJson } from './test-support';

/** The Ukrainian Edition's own Decor, the valid shape the cases below change. */
const decor = EditionDecorSchema.parse(repoJson('editions/uk/decor/decor.json'));

const shape = { path: 'M0 0h2v2H0z', fill: 'ink' } as const;

describe('the Edition Decor', () => {
  it('reads the Ukrainian Edition’s Decor and its splash', () => {
    expect(decor.mascot?.width).toBeGreaterThan(0);
    expect(issuesOf(SplashDecorSchema, repoJson('editions/uk/decor/splash.json'))).toEqual([]);
    expect(issuesOf(EditionDecorSchema, {})).toEqual([]);
  });

  it('refuses a Mascot shape whose path is not SVG path data, or with no shapes', () => {
    const accessory = { shapes: [shape], replacesHat: true };
    const motifs = (motif: unknown) => ({
      seasons: { winter: motif, spring: motif, summer: motif, autumn: motif },
    });

    expect(issuesOf(EditionDecorSchema, motifs({ accessory }))).toEqual([]);
    expect(
      issuesOf(EditionDecorSchema, motifs({ accessory: { ...accessory, shapes: [] } })),
    ).toHaveLength(4);
    expect(
      issuesOf(
        EditionDecorSchema,
        motifs({ accessory: { ...accessory, shapes: [{ ...shape, path: 'circle(0 0 2)' }] } }),
      ),
    ).toHaveLength(4);
  });

  it('takes a stroke with its width, or a fill, and an opacity from 0 to 1', () => {
    const holiday = (shapes: unknown[]) => ({
      holidays: [
        {
          rule: { kind: 'fixed', day: 24, month: 8 },
          motif: { accessory: { shapes, replacesHat: false } },
        },
      ],
    });

    expect(
      issuesOf(
        EditionDecorSchema,
        holiday([{ path: 'M1 1 L2 2', stroke: '#140C0A', width: 2, opacity: 0.5 }]),
      ),
    ).toEqual([]);
    expect(issuesOf(EditionDecorSchema, holiday([{ path: 'M1 1', stroke: 'ink' }]))).toHaveLength(
      1,
    );
    expect(issuesOf(EditionDecorSchema, holiday([{ ...shape, opacity: 2 }]))).toHaveLength(1);
  });

  it('takes a Category pictogram of a polygon of three points or a circle inside the grid', () => {
    const art = (large: unknown) => ({
      categories: {
        misc: { pictogram: { large, small: { kind: 'circle', radius: 50 } }, cover: 'ink' },
      },
    });

    expect(
      issuesOf(
        EditionDecorSchema,
        art({
          kind: 'polygon',
          points: [
            [0, 0],
            [100, 0],
            [50, 100],
          ],
        }),
      ),
    ).toEqual([]);
    expect(
      issuesOf(
        EditionDecorSchema,
        art({
          kind: 'polygon',
          points: [
            [0, 0],
            [100, 0],
          ],
        }),
      ),
    ).toHaveLength(1);
    expect(
      issuesOf(
        EditionDecorSchema,
        art({
          kind: 'polygon',
          points: [
            [0, 0],
            [101, 0],
            [50, 50],
          ],
        }),
      ),
    ).toHaveLength(1);
    expect(issuesOf(EditionDecorSchema, art({ kind: 'circle', radius: 51 }))).toHaveLength(1);
  });
});

describe('the rule of a holiday', () => {
  it('takes a fixed day only of a day the month has', () => {
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 29, month: 2 })).toEqual([]);
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 31, month: 12 })).toEqual([]);
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 31, month: 1 })).toEqual([]);
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 30, month: 2 })).toEqual([
      'day: Expected a day that month has',
    ]);
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 31, month: 4 })).toHaveLength(1);
    expect(issuesOf(HolidayRuleSchema, { kind: 'fixed', day: 31, month: 11 })).toHaveLength(1);
  });

  it('takes a weekday of a month, first to fourth', () => {
    const rule = { kind: 'nthWeekday', nth: 4, weekday: 'sunday', month: 5 };

    expect(issuesOf(HolidayRuleSchema, rule)).toEqual([]);
    expect(issuesOf(HolidayRuleSchema, { ...rule, nth: 5 })).toHaveLength(1);
    expect(issuesOf(HolidayRuleSchema, { ...rule, weekday: 'sun' })).toHaveLength(1);
  });
});
