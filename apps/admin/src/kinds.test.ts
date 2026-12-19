import type { Idiom, Word } from '@slovo/contracts';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  kindEditorOf,
  kindFieldsOf,
  kindNameOf,
  type KindEditorOf,
} from './components/content-editor/kinds';

describe('the content editor of a kind', () => {
  it('names a kind as the owner reads it, and an unknown one by itself', () => {
    expect(kindNameOf('word')).toBe('Слова');
    expect(kindNameOf('crosswordDay')).toBe('Кросворди дня');
    expect(kindNameOf('share-card')).toBe('share-card');
  });

  it('gives the fields of a kind, and none for an unknown one', () => {
    expect(kindFieldsOf('idiom').map(({ name }) => name)).toContain('expression');
    expect(kindEditorOf('tip')?.kind).toBe('tip');
    expect(kindEditorOf('share-card')).toBeUndefined();
    expect(kindFieldsOf('share-card')).toEqual([]);
  });

  it('names only the fields the contracts declare for the kind', () => {
    expectTypeOf<KindEditorOf<'word'>['fields'][number]['name']>().toEqualTypeOf<
      Extract<keyof Word, string>
    >();
    expectTypeOf<KindEditorOf<'idiom'>['fields'][number]['name']>().toEqualTypeOf<
      Extract<keyof Idiom, string>
    >();
  });
});
