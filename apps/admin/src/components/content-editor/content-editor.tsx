import {
  CONTENT_PAGE_SIZE,
  RecordingsFilterSchema,
  type RecordingsFilter,
} from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { adminApi } from '../../api';
import { KindTabs } from './kind-tabs';
import { formatMoment } from '../../format';
import { cn } from '../../lib/utils';
import { IllustrationUpload } from './illustration';
import { CONTENT_KINDS, type ContentKind, type KindEditor } from './kinds';
import { Pager } from '../pager';
import { RecordForm, type Written } from './record-form';
import { OtherVoicesBatch, takesOtherVoices } from './other-voices';
import { RecordingsCell } from './recordings-cell';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { SilkSelect } from '../ui/silk-select';
import { Skeleton } from '../ui/skeleton';

/** A field of the search row: as tall as its buttons, white on the glass. */
const FIELD = 'silk-field h-[42px]';

/** The Озвучка filter of the word list: all, or the words short of or with every voice. */
const VOICED_OPTIONS = [
  { value: '', label: 'Озвучка: усі' },
  { value: 'incomplete', label: 'Не в усіх голосах' },
  { value: 'complete', label: 'В усіх голосах' },
] as const;

/** The record the editor has open: none, a new one, or one by its id. */
type Open =
  | { readonly at: 'none' }
  | { readonly at: 'create' }
  | { readonly at: 'edit'; readonly id: string };

const NONE: Open = { at: 'none' };

/** Tailwind's `xl`: from here up the open record stands beside the list, not under it. */
const SIDE_BY_SIDE = '(min-width: 1280px)';
/** The phone layout: the open record rises as a sheet over the list (styles.css). */
const PHONE = '(max-width: 760px)';

// jsdom has no matchMedia: a screen that can't tell lays the editor side by side.
const matches = (query: string, otherwise: boolean) =>
  typeof window.matchMedia !== 'function' ? otherwise : window.matchMedia(query).matches;

/** One record of an Edition as its form edits it; Записи and the Content queue share it. */
export const recordQuery = (editionId: string, kind: ContentKind, id: string) => ({
  queryKey: ['content', 'record', editionId, kind, id],
  queryFn: async () => {
    const read = await adminApi.content.record({ editionId, kind, id });
    // A Curated Collection that appeared by the time it is read keeps its date.
    const { appearedAt } = read;
    return {
      ...read,
      appeared: appearedAt !== undefined && Date.parse(appearedAt) <= Date.now(),
    };
  },
});

/**
 * The content editor of one Edition: its card read-only, then per kind the
 * records by a text query, and the open record's fields. Every save publishes
 * a new content version (ADR 0090). A link may name the record it opens with.
 */
export function ContentEditor({
  editionId,
  opened,
}: {
  readonly editionId: string;
  readonly opened?: { readonly kind: ContentKind; readonly id: string } | undefined;
}) {
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<KindEditor>(
    CONTENT_KINDS.find((each) => each.kind === opened?.kind) ?? CONTENT_KINDS[0] ?? never(),
  );
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // Words only: the filter by Recordings (ADR 0195).
  const [voiced, setVoiced] = useState<RecordingsFilter>();
  const [open, setOpen] = useState<Open>(
    opened === undefined ? NONE : { at: 'edit', id: opened.id },
  );
  const [written, setWritten] = useState<Written>();
  const kind = editor.kind;
  const recordings = kind === 'word' ? voiced : undefined;
  // The Words picked for «Додати інші голоси» belong to the list they were picked on:
  // another page, kind, query or filter starts with none, so a batch is at most a page.
  const [pick, setPick] = useState<{ readonly list: string; readonly ids: ReadonlySet<string> }>();

  const listKey = ['content', 'records', editionId, kind, query, recordings, page] as const;
  const records = useQuery({
    queryKey: listKey,
    queryFn: () =>
      adminApi.content.records({
        editionId,
        kind,
        page,
        ...(query === '' ? {} : { query }),
        ...(recordings === undefined ? {} : { recordings }),
      }),
    placeholderData: keepPreviousData,
  });
  const list = JSON.stringify(listKey);
  const picked = pick?.list === list ? pick.ids : new Set<string>();
  const onPick = (ids: ReadonlySet<string>) => {
    setPick({ list, ids });
  };
  const openId = open.at === 'edit' ? open.id : undefined;
  const record = useQuery({
    ...recordQuery(editionId, kind, openId ?? ''),
    enabled: openId !== undefined,
  });

  const panel = useRef<HTMLDivElement>(null);
  const choose = (next: Open) => {
    setOpen(next);
    setWritten(undefined);
    // Side by side the panel already stands in view; stacked it sits under the list.
    if (next.at !== 'none' && !matches(SIDE_BY_SIDE, true) && !matches(PHONE, false)) {
      panel.current?.scrollIntoView({ block: 'start' });
    }
  };
  const onWritten = (next: Written) => {
    setWritten(next);
    void queryClient.invalidateQueries({ queryKey: ['content'] });
    if (open.at === 'create') setOpen({ at: 'edit', id: next.id });
  };

  return (
    <div className="flex flex-col gap-[18px]">
      <KindTabs
        kind={kind}
        onPick={(each) => {
          setEditor(each);
          setPage(1);
          choose(NONE);
        }}
      />

      <div className="flex flex-col gap-[18px] xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start">
        {/* Like the editor beside it, the list fits the viewport and its rows scroll inside. */}
        <div className="silk-card flex max-h-[calc(100dvh-7.25rem)] min-h-0 flex-col gap-3 rounded-[28px] p-[18px] max-[760px]:rounded-[22px] max-[760px]:p-4 xl:sticky xl:top-24">
          <div className="flex flex-wrap items-center gap-2">
            <form
              role="search"
              className="flex min-w-[200px] flex-1 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(search.trim());
                setPage(1);
              }}
            >
              <Input
                aria-label="Пошук"
                placeholder="Пошук"
                className="h-[42px] min-w-0 flex-1"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
              <Button
                variant="bare"
                type="submit"
                className="h-[42px] rounded-[14px] bg-sunk px-4 text-sm font-medium hover:bg-row"
              >
                Шукати
              </Button>
            </form>
            {kind === 'word' && (
              <SilkSelect
                label="Озвучка"
                value={voiced ?? ''}
                options={VOICED_OPTIONS}
                onChange={(next) => {
                  setVoiced(RecordingsFilterSchema.safeParse(next).data);
                  setPage(1);
                }}
                className={FIELD}
              />
            )}
            <Button
              variant="bare"
              type="button"
              className="silk-spectrum h-[42px] rounded-[14px] px-[18px] text-sm font-semibold text-white shadow-[0_8px_20px_#b061ff44]"
              onClick={() => {
                choose({ at: 'create' });
              }}
            >
              Додати
            </Button>
          </div>
          {kind === 'word' && records.data !== undefined && (
            <OtherVoicesBatch
              editionId={editionId}
              page={records.data.records}
              picked={picked}
              onPick={onPick}
            />
          )}
          <div className="silk-scroll min-h-[160px] flex-1">
            <table aria-label="Записи" className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-xs font-medium text-subtle [&>th]:sticky [&>th]:top-0 [&>th]:z-[1] [&>th]:border-b-[6px] [&>th]:border-transparent [&>th]:bg-surface-solid [&>th]:bg-clip-padding [&>th:first-child]:rounded-l-[12px] [&>th:last-child]:rounded-r-[12px]">
                  <th scope="col" className="px-2.5 py-2 text-left font-medium">
                    Запис
                  </th>
                  <th
                    scope="col"
                    className="w-[64px] px-2 py-2 text-left font-medium max-[760px]:hidden"
                  >
                    Версія
                  </th>
                  <th
                    scope="col"
                    className="w-[84px] px-2 py-2 text-left font-medium max-[760px]:hidden"
                  >
                    Стан
                  </th>
                  {kind === 'word' && (
                    <th
                      scope="col"
                      className="w-[42%] px-2.5 py-2 text-left font-medium max-[760px]:w-[96px]"
                    >
                      Озвучка
                    </th>
                  )}
                </tr>
              </thead>
              <tbody aria-busy={records.isPending}>
                {records.isPending
                  ? [0, 1, 2, 3, 4, 5].map((index) => (
                      <tr key={index} aria-hidden>
                        <td colSpan={kind === 'word' ? 4 : 3} className="py-1">
                          <Skeleton className="h-10 w-full rounded-[14px]" />
                        </td>
                      </tr>
                    ))
                  : null}
                {records.data?.records.map((each) => (
                  <tr
                    key={each.id}
                    className={cn(
                      '[&>td]:py-2.5 [&>td:first-child]:rounded-l-[14px] [&>td:last-child]:rounded-r-[14px] hover:[&>td]:bg-row',
                      each.id === openId && '[&>td]:bg-primary-soft hover:[&>td]:bg-primary-soft',
                      each.retired && 'opacity-55',
                    )}
                  >
                    <td className="px-2.5">
                      {kind === 'word' && takesOtherVoices(each) && (
                        <input
                          type="checkbox"
                          aria-label={`Вибрати: ${each.label}`}
                          className="mr-2 size-4 align-middle accent-primary"
                          checked={picked.has(each.id)}
                          onChange={() => {
                            const next = new Set(picked);
                            if (!next.delete(each.id)) next.add(each.id);
                            onPick(next);
                          }}
                        />
                      )}
                      <Button
                        variant="bare"
                        type="button"
                        className={cn(
                          'text-left font-semibold hover:underline',
                          each.retired && 'line-through',
                        )}
                        onClick={() => {
                          choose({ at: 'edit', id: each.id });
                        }}
                      >
                        {each.label}
                      </Button>
                    </td>
                    <td className="px-2 font-mono text-xs text-muted-foreground max-[760px]:hidden">
                      {each.recordVersion}
                    </td>
                    <td className="px-2 text-xs text-muted-foreground max-[760px]:hidden">
                      {each.retired ? 'виведено' : 'чинний'}
                    </td>
                    {kind === 'word' && (
                      <td className="px-2.5">
                        {each.recordings !== undefined && (
                          <RecordingsCell
                            editionId={editionId}
                            id={each.id}
                            label={each.label}
                            recordings={each.recordings}
                            retired={each.retired}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {records.data !== undefined && (
            <Pager
              label="Сторінки записів"
              page={page}
              pageSize={CONTENT_PAGE_SIZE}
              total={records.data.total}
              onPage={setPage}
            />
          )}
        </div>

        {open.at !== 'none' && (
          <div
            aria-hidden
            className="editor-backdrop"
            onClick={() => {
              choose(NONE);
            }}
          />
        )}
        <div
          ref={panel}
          data-editor={open.at === 'none' ? '0' : '1'}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && matches(PHONE, false)) choose(NONE);
          }}
          className="silk-card relative flex scroll-mt-24 flex-col gap-4 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4 xl:sticky xl:top-24 xl:max-h-[calc(100vh-7.25rem)] xl:overflow-y-auto"
        >
          {open.at !== 'none' && (
            <span
              aria-hidden
              className="mx-auto -mt-1 -mb-1.5 hidden h-[5px] w-10 rounded-[9px] bg-foreground/15 max-[760px]:block"
            />
          )}
          {open.at !== 'none' && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 max-[760px]:pr-11">
              <h2 className="font-display text-[26px] font-bold">
                {open.at === 'create'
                  ? `Новий запис: ${editor.name}`
                  : (records.data?.records.find(({ id }) => id === open.id)?.label ?? '')}
              </h2>
              {record.data !== undefined && open.at === 'edit' && (
                <span
                  className={cn(
                    'flex items-center gap-[7px] rounded-full px-[11px] py-[5px] text-xs font-semibold',
                    record.data.retired ? 'bg-sunk text-muted-foreground' : 'bg-ok-soft text-ok',
                  )}
                >
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {record.data.retired
                    ? 'Виведено з ужитку'
                    : `Опубліковано, версія ${String(record.data.recordVersion)}`}
                </span>
              )}
              <Button
                variant="bare"
                type="button"
                aria-label="Закрити"
                className="absolute top-3.5 right-3.5 hidden size-9 items-center justify-center rounded-xl bg-sunk text-lg font-semibold max-[760px]:flex"
                onClick={() => {
                  choose(NONE);
                }}
              >
                ×
              </Button>
            </div>
          )}
          {open.at === 'none' && (
            <p className="text-sm text-muted-foreground">
              Оберіть запис у списку або натисніть «Додати».
            </p>
          )}
          {written !== undefined && (
            <p role="status" className="text-sm">
              {`Опубліковано, версія контенту ${String(written.contentVersion)}`}
            </p>
          )}
          {(written?.needsNewRecording ?? record.data?.needsNewRecording) === true && (
            <p className="text-sm text-destructive">потребує нового запису</p>
          )}
          {record.data?.sourceRefused !== undefined && (
            <p className="text-sm text-destructive">
              {`Джерело відмовило перевірці цитати: HTTP ${String(record.data.sourceRefused.status)}, ${formatMoment(record.data.sourceRefused.at)}. Наступна спроба через добу.`}
            </p>
          )}
          {open.at === 'create' && (
            <RecordForm
              key={`${kind}:new`}
              editionId={editionId}
              editor={editor}
              fields={{}}
              record={open}
              onWritten={onWritten}
            />
          )}
          {open.at === 'edit' && record.data !== undefined && (
            <RecordForm
              key={`${kind}:${open.id}`}
              editionId={editionId}
              editor={editor}
              fields={record.data.fields}
              record={{ at: 'edit', id: open.id, recordVersion: record.data.recordVersion }}
              appeared={record.data.appeared}
              voiced={records.data?.records.find(({ id }) => id === open.id)?.recordings}
              onWritten={onWritten}
            />
          )}
          {open.at === 'edit' && kind === 'word' && record.data !== undefined && (
            <IllustrationUpload
              key={open.id}
              editionId={editionId}
              id={open.id}
              illustration={record.data.illustration}
              onUploaded={(contentVersion) => {
                onWritten({
                  id: open.id,
                  recordVersion: record.data.recordVersion,
                  contentVersion,
                });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function never(): never {
  throw new Error('The content editor has no kinds');
}
