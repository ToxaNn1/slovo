import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { adminApi } from '../../api';
import { ConfirmDialog } from '../confirm-dialog';
import { Button } from '../ui/button';
import { voicesRefusalText } from './recordings-cell';

type ListedRecord = AdminApiOutputs['content']['records']['records'][number];

/** A Word that takes «Додати інші голоси»: live, short of a voice and not on the list yet (ADR 0195). */
export function takesOtherVoices(record: ListedRecord): boolean {
  const { recordings } = record;
  return (
    recordings !== undefined &&
    !record.retired &&
    recordings.live < recordings.of &&
    !recordings.allVoices
  );
}

const plural = new Intl.PluralRules('uk');

/** «до N слова / слів». */
const ofWords = (count: number) =>
  `${String(count)} ${plural.select(count) === 'one' ? 'слова' : 'слів'}`;

/** «N запис / записи / записів». */
function recordings(count: number): string {
  const form = plural.select(count);
  return `${String(count)} ${form === 'one' ? 'запис' : form === 'few' ? 'записи' : 'записів'}`;
}

/** The Words a batch did not add, each with what the admin reads of its refusal. */
class BatchRefusal extends Error {
  constructor(
    readonly failed: readonly { readonly label: string; readonly why: string }[],
    readonly of: number,
  ) {
    super('not every Word was added');
  }
}

const batchRefusalText = (error: unknown) =>
  error instanceof BatchRefusal
    ? `Не додано ${String(error.failed.length)} з ${String(error.of)}. ${error.failed
        .map(({ label, why }) => `${label}: ${why}`)
        .join('; ')}`
    : voicesRefusalText(error);

/**
 * «Додати інші голоси» for the picked Words of one page at one confirmation:
 * the same request as each row's button, one Word after another. A batch
 * never reaches past the page on screen, so one confirmation asks for at
 * most a page of Words (the Railway cost guard). Words that were refused
 * stay picked; the others leave the pick once the list reloads.
 */
export function OtherVoicesBatch({
  editionId,
  page,
  picked,
  onPick,
}: {
  readonly editionId: string;
  /** The Words of the page on screen. */
  readonly page: readonly ListedRecord[];
  readonly picked: ReadonlySet<string>;
  readonly onPick: (next: ReadonlySet<string>) => void;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const takers = page.filter(takesOtherVoices);
  const chosen = takers.filter(({ id }) => picked.has(id));
  const missing = chosen.reduce(
    (sum, { recordings: each }) => sum + (each === undefined ? 0 : each.of - each.live),
    0,
  );
  const allPicked = takers.length > 0 && chosen.length === takers.length;

  const run = async () => {
    const failed: { label: string; why: string }[] = [];
    const left = new Set<string>();
    // One after another: the backend takes one Word per request.
    for (const { id, label } of chosen) {
      try {
        await adminApi.content.addOtherVoices({ editionId, id });
      } catch (error) {
        failed.push({ label, why: voicesRefusalText(error) });
        left.add(id);
      }
    }
    onPick(left);
    await queryClient.invalidateQueries();
    if (failed.length > 0) throw new BatchRefusal(failed, chosen.length);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <label className="flex items-center gap-2 text-muted-foreground">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={allPicked}
          disabled={takers.length === 0}
          onChange={() => {
            onPick(allPicked ? new Set() : new Set(takers.map(({ id }) => id)));
          }}
        />
        Вибрати всі на сторінці
      </label>
      <Button
        variant="bare"
        type="button"
        disabled={chosen.length === 0}
        className="h-[34px] rounded-[12px] bg-sunk px-3.5 text-[13px] font-semibold text-link hover:bg-row disabled:text-subtle"
        onClick={() => {
          setConfirming(true);
        }}
      >
        {`Додати інші голоси (${String(chosen.length)})`}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={`Додати інші голоси до ${ofWords(chosen.length)}?`}
          confirmLabel="Додати"
          asksReason={false}
          onConfirm={run}
          onClose={() => {
            setConfirming(false);
          }}
          refusalText={batchRefusalText}
        >
          <p>
            {`Наступний запуск запису озвучить ці слова в голосах, яких їм бракує: це ${recordings(missing)}.`}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
