import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { adminApi } from '../../api';
import { cn } from '../../lib/utils';
import { categoryOptionsOf, kindEditorOf } from '../content-editor/kinds';
import { RecordForm } from '../content-editor/record-form';
import { readableField } from '../content-review/readable';
import { Button } from '../ui/button';
import { type Batch, type BatchRecord, CHANGES, kindName, recordName } from './batch-parts';
import { type DraftRow, draftRows } from './draft-rows';

/** The fields that make a Word's grammar line, in the order it reads them. */
const GRAMMAR = ['partOfSpeech', 'gender', 'aspect'];

/**
 * The right pane: a Draft read first (its word with the stressed letter
 * marked, its grammar, its fields, a changed one with the live value struck
 * out before the Draft's), «Редагувати» opening it in the record form.
 */
export function DraftPane({
  batch,
  record,
  ticked,
  onEdit,
  onEdited,
  onChanged,
  onToggle,
}: {
  batch: Batch;
  record: BatchRecord;
  ticked: boolean;
  /** The owner starts to edit this Draft. */
  onEdit: () => void;
  /** The owner's edit is saved: the Draft's revision now. */
  onEdited: (revision: string) => void;
  /** A save found the Draft changed since the edit began. */
  onChanged: () => void;
  onToggle: () => void;
}) {
  // The Draft as it was when the owner began to edit it: what a save names.
  const [editing, setEditing] = useState<BatchRecord>();
  const [saved, setSaved] = useState(false);
  const editor = kindEditorOf(record.kind);
  const card = useQuery({
    queryKey: ['edition-card', batch.editionId],
    queryFn: () => adminApi.editionCard({ editionId: batch.editionId }),
  });
  const categories = categoryOptionsOf(card.data);
  const change = CHANGES[record.change];
  const fields = editor?.fields ?? [];
  const stress = fields.find((field) => field.control.type === 'stress');
  const stressOf = stress?.control.type === 'stress' ? stress.control.of : undefined;
  const stressText =
    stress === undefined ? undefined : readableField(stress, record.fields, categories);
  const grammar = GRAMMAR.flatMap((name) => {
    const field = fields.find((each) => each.name === name);
    const text = field === undefined ? undefined : readableField(field, record.fields, categories);
    return text === undefined ? [] : [text];
  });
  // What the head already says is listed only when the Batch changes it.
  const inHead = new Set([stress?.name, stressOf, ...GRAMMAR]);
  const rows = draftRows(fields, record, categories).filter(
    (row) => !inHead.has(row.name) || row.changed,
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="font-display text-[28px] font-bold break-words">
          <StressedLabel record={record} of={stressOf} />
        </h3>
        <span className={cn('rounded-full px-[11px] py-1 text-xs font-semibold', change.className)}>
          {change.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        <span>{kindName(record.kind)}</span>
        {stressText === undefined ? null : (
          <span className="rounded-full bg-primary-soft px-[9px] py-[3px] text-xs font-semibold text-primary">
            {`Наголос: ${stressText}`}
          </span>
        )}
        {grammar.length === 0 ? null : <span>{grammar.join(' · ')}</span>}
      </div>
      {saved ? (
        <p role="status" className="text-sm">
          Чернетку збережено
        </p>
      ) : null}
      {editing !== undefined && editor !== undefined ? (
        <RecordForm
          editionId={batch.editionId}
          editor={editor}
          fields={editing.fields}
          record={{
            at: 'draft',
            batchId: batch.id,
            id: record.id,
            revision: editing.revision,
            onSaved: (revision) => {
              setEditing(undefined);
              setSaved(true);
              onEdited(revision);
            },
            onChanged,
            onCancel: () => {
              setEditing(undefined);
            },
          }}
        />
      ) : (
        <>
          <dl className="grid grid-cols-[minmax(120px,max-content)_minmax(0,1fr)] gap-x-5 gap-y-2 text-[13px]">
            {rows.map((row) => (
              <DraftField key={row.name} row={row} />
            ))}
          </dl>
          <div className="flex flex-wrap gap-2.5">
            {record.change === 'retired' || editor === undefined ? null : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSaved(false);
                  setEditing(record);
                  onEdit();
                }}
              >
                Редагувати
              </Button>
            )}
            <Button type="button" variant={ticked ? 'ghost' : 'secondary'} onClick={onToggle}>
              {ticked ? 'Не публікувати цей запис' : 'Включити в публікацію'}
            </Button>
          </div>
        </>
      )}
    </>
  );
}

/** The record's label with its stressed letters coloured and underlined. */
function StressedLabel({ record, of }: { record: BatchRecord; of: string | undefined }) {
  const name = recordName(record);
  const stress = record.fields['stress'];
  if (of === undefined || record.fields[of] !== name || !Array.isArray(stress)) return name;
  return Array.from(name).map((letter, at) =>
    stress.includes(at) ? (
      <u key={at} className="text-primary decoration-2 underline-offset-4">
        {letter}
      </u>
    ) : (
      letter
    ),
  );
}

/** One field of a Draft as text; a changed one the live value struck out on pink, then the Draft's on green. */
function DraftField({ row: { label, now, before, changed } }: { row: DraftRow }) {
  return (
    <div className="contents">
      <dt className="break-words text-muted-foreground">{label}</dt>
      {changed ? (
        <dd className="flex min-w-0 flex-col items-start gap-1 break-words whitespace-pre-wrap">
          {before === undefined ? null : (
            <del className="max-w-full rounded-[6px] bg-destructive-soft px-1.5 text-destructive">
              {before}
            </del>
          )}
          {now === undefined ? null : (
            <ins className="max-w-full rounded-[6px] bg-ok-soft px-1.5 text-ok no-underline">
              {now}
            </ins>
          )}
        </dd>
      ) : (
        <dd className="min-w-0 break-words whitespace-pre-wrap">{now}</dd>
      )}
    </div>
  );
}
