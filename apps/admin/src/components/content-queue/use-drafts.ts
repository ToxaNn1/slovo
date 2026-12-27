import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { adminApi } from '../../api';
import { type BatchRecord, keyOf } from './batch-parts';

/** The Drafts of `next` that are new or written again since `previous`, but for the owner's own edits. */
function changedSince(
  previous: readonly BatchRecord[],
  next: readonly BatchRecord[],
  own: ReadonlyMap<string, string>,
): readonly BatchRecord[] {
  const revisions = new Map(previous.map((record) => [keyOf(record), record.revision]));
  return next.filter((record) => {
    const key = keyOf(record);
    return (
      record.revision !== undefined &&
      record.revision !== revisions.get(key) &&
      record.revision !== own.get(key)
    );
  });
}

/**
 * The Drafts of a held Batch as its window shows them: read anew each time
 * the window opens, then only when the owner writes or a publish finds one
 * changed, so nothing changes silently under the owner's eyes. `changed` holds
 * every Draft that came back different while the window was open.
 */
export function useDrafts(batchId: string, onSeen: (revision: string) => void) {
  const queryClient = useQueryClient();
  const queryKey = ['contentQueue', 'batchRecords', batchId];
  const own = useRef(new Map<string, string>());
  const [changed, setChanged] = useState<readonly BatchRecord[]>([]);
  const written = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const read = await adminApi.contentQueue.batchRecords({ batchId }, { signal });
      const previous = queryClient.getQueryData<typeof read>(queryKey);
      if (previous !== undefined) {
        const fresh = changedSince(previous.records, read.records, own.current);
        const keys = new Set(fresh.map(keyOf));
        setChanged((known) => [...known.filter((record) => !keys.has(keyOf(record))), ...fresh]);
      }
      if (read.revision !== undefined) onSeen(read.revision);
      return read;
    },
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return {
    written,
    changed,
    reread: () => queryClient.invalidateQueries({ queryKey }),
    /** The owner's own edit: the Drafts and the queue's cards read again. */
    onEdited: (record: BatchRecord, revision: string) => {
      own.current.set(keyOf(record), revision);
      void queryClient.invalidateQueries({ queryKey: ['contentQueue'] });
    },
  };
}
