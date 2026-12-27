import type { CategoryOptions, EditorField, FieldControl } from '../content-editor/kinds';
import { readableField } from '../content-review/readable';
import type { BatchRecord } from './batch-parts';

type Fields = Readonly<Record<string, unknown>>;

/** One field of a Draft as the owner reads it: its value now and, for a changed one, the live one. */
export interface DraftRow {
  readonly name: string;
  readonly label: string;
  readonly now: string | undefined;
  readonly before: string | undefined;
  readonly changed: boolean;
}

/** The fields the editor does not write, by the name the owner reads; any other shows its own name. */
const OTHER_LABELS: Readonly<Record<string, string>> = {
  exceptions: 'Винятки',
  replacedBy: 'Замінено на',
  retired: 'Знято з ужитку',
};

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value with its empty parts left out and its keys in order, so two equal ones have one JSON. */
function plain(value: unknown): unknown {
  if (value === null || value === '') return undefined;
  if (Array.isArray(value)) return value.length === 0 ? undefined : value.map(plain);
  if (!isRecord(value)) return value;
  const parts = Object.entries(value)
    .map(([name, part]) => [name, plain(part)] as const)
    .filter(([, part]) => part !== undefined)
    .toSorted(([a], [b]) => (a < b ? -1 : 1));
  return parts.length === 0 ? undefined : Object.fromEntries(parts);
}

/** A value's JSON; none for an empty one. */
const jsonOf = (value: unknown): string | undefined => {
  const kept = plain(value);
  return kept === undefined ? undefined : JSON.stringify(kept);
};

/** A value the editor has no control for: a text as it is, anything else as JSON. */
function rawText(value: unknown): string | undefined {
  if (typeof value === 'boolean') return value ? 'так' : 'ні';
  return typeof value === 'string' && value !== '' ? value : jsonOf(value);
}

/** What a control's own text leaves out: each nested part the editor does not know, by its name. */
function unknownParts(control: FieldControl, value: unknown): readonly string[] {
  if (control.type === 'list' && Array.isArray(value)) {
    return value.flatMap((item) => unknownParts(control.item, item));
  }
  if (control.type !== 'object' || !isRecord(value)) return [];
  return Object.entries(value).flatMap(([name, part]) => {
    const known = control.fields.find((field) => field.name === name);
    if (known !== undefined) return unknownParts(known.control, part);
    const text = rawText(part);
    return text === undefined ? [] : [`${name}: ${text}`];
  });
}

/** A field's whole value as text: as the editor reads it, then the parts it does not know. */
function fieldText(
  field: EditorField | undefined,
  name: string,
  fields: Fields,
  categories: CategoryOptions,
): string | undefined {
  const value = fields[name];
  if (field === undefined) return rawText(value);
  const parts = [readableField(field, fields, categories), ...unknownParts(field.control, value)];
  const text = parts.filter((part) => part !== undefined).join('\n');
  return text === '' ? jsonOf(value) : text;
}

/** A field that says nothing to the owner: the id and the kind, which the head names, and «not retired». */
const saysNothing = (
  name: string,
  { kind, fields, before }: Pick<BatchRecord, 'kind' | 'fields' | 'before'>,
) =>
  name === 'id' ||
  (name === 'kind' && (fields[name] ?? kind) === kind && (before?.[name] ?? kind) === kind) ||
  (name === 'retired' && fields[name] !== true && before?.[name] !== true);

/**
 * Every field a Draft or its live record holds, first the editor's in its
 * order, then the ones it does not know, so nothing is published unread. Two
 * values that differ yet read the same show as JSON.
 */
export function draftRows(
  known: readonly EditorField[],
  record: Pick<BatchRecord, 'kind' | 'fields' | 'before'>,
  categories: CategoryOptions,
): readonly DraftRow[] {
  const { fields, before } = record;
  const names = new Set([
    ...known.map((field) => field.name),
    ...Object.keys(fields),
    ...Object.keys(before ?? {}),
  ]);
  return [...names].flatMap((name) => {
    if (saysNothing(name, record)) return [];
    const field = known.find((each) => each.name === name);
    const label = field?.label ?? OTHER_LABELS[name] ?? name;
    const now = fieldText(field, name, fields, categories);
    if (before === null) {
      return now === undefined ? [] : [{ name, label, now, before: undefined, changed: false }];
    }
    const was = fieldText(field, name, before, categories);
    const changed = jsonOf(fields[name]) !== jsonOf(before[name]);
    if (now === undefined && was === undefined) return [];
    return changed && now === was
      ? [{ name, label, now: jsonOf(fields[name]), before: jsonOf(before[name]), changed }]
      : [{ name, label, now, before: was, changed: changed || now !== was }];
  });
}
