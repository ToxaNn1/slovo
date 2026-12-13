import { describe, expect, it } from 'vitest';

import { IdiomOutputSchema, IdiomSchema } from './idiom';

const placeName = {
  id: 'i_1',
  expression: 'Лиса Гора',
  idiomType: 'placeName',
  primaryDefinition: 'Гора під Києвом.',
  etymology: 'За переказом, там збиралися відьми.',
  sources: [{ title: 'СУМ' }],
};

/** Where an Idiom fails to parse, and why; none when it parses. */
function issuesOf(
  idiom: object,
  schema: typeof IdiomSchema | typeof IdiomOutputSchema = IdiomSchema,
) {
  return schema
    .safeParse(idiom)
    .error?.issues.map(({ path, message }) => [path.join('.'), message]);
}

describe('an Idiom', () => {
  it('takes a place name with its etymology, and an idiom without one', () => {
    expect(issuesOf(placeName)).toBeUndefined();
    expect(issuesOf({ ...placeName, idiomType: 'idiom', etymology: undefined })).toBeUndefined();
  });

  it('refuses a place name without its etymology, as an output too', () => {
    const issues = [
      ['etymology', 'Required for a place name: its etymology tells the story of its name'],
    ];

    expect(issuesOf({ ...placeName, etymology: undefined })).toEqual(issues);
    expect(issuesOf({ ...placeName, etymology: undefined }, IdiomOutputSchema)).toEqual(issues);
  });

  it('refuses an expression that is not in Unicode NFC', () => {
    expect(issuesOf({ ...placeName, expression: 'Їжакове'.normalize('NFD') })).toEqual([
      ['expression', 'Expected the expression in Unicode NFC, with every letter composed'],
    ]);
  });

  it('stays in every game unless the editor keeps it out, and refuses a mark that is not a yes or a no', () => {
    expect(IdiomSchema.parse(placeName).outOfGame).toBe(false);
    expect(IdiomSchema.parse({ ...placeName, outOfGame: true }).outOfGame).toBe(true);
    expect(IdiomOutputSchema.parse({ ...placeName, outOfGame: true }).outOfGame).toBe(true);
    expect(issuesOf({ ...placeName, outOfGame: 1 })?.map(([path]) => path)).toEqual(['outOfGame']);
  });

  it('takes a Distractor pool of 3 to 10 other Idioms, never its own id or a Word', () => {
    const pool = ['i_2', 'i_3', 'i_4', 'i_5', 'i_6', 'i_7'];

    expect(IdiomSchema.parse({ ...placeName, distractorIds: pool }).distractorIds).toEqual(pool);
    expect(IdiomSchema.parse(placeName).distractorIds).toBeUndefined();
    expect(issuesOf({ ...placeName, distractorIds: pool }, IdiomOutputSchema)).toBeUndefined();
    expect(issuesOf({ ...placeName, distractorIds: [...pool, 'i_1'] })).toEqual([
      ['distractorIds', 'An Entry is not its own Distractor'],
    ]);
    expect(issuesOf({ ...placeName, distractorIds: [...pool, 'i_2'] })).toEqual([
      ['distractorIds', 'Distractor ids must not repeat'],
    ]);
    expect(issuesOf({ ...placeName, distractorIds: pool.slice(3) })).toBeUndefined();
    expect(issuesOf({ ...placeName, distractorIds: pool.slice(4) })).toHaveLength(1);
    expect(issuesOf({ ...placeName, distractorIds: [...pool.slice(1), 'w_2'] })).toHaveLength(1);
  });

  it('takes the day its wrong options were checked and refuses a day that is not one', () => {
    expect(IdiomSchema.parse(placeName).distractorsCheckedOn).toBeUndefined();
    expect(
      IdiomSchema.parse({ ...placeName, distractorsCheckedOn: '2026-12-11' }).distractorsCheckedOn,
    ).toBe('2026-12-11');
    expect(issuesOf({ ...placeName, distractorsCheckedOn: 'вчора' })?.[0]?.[0]).toBe(
      'distractorsCheckedOn',
    );
  });
});
