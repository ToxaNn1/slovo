import { describe, expect, it } from '@jest/globals';
import { fireEvent, screen } from '@testing-library/react-native';

import { editionStrings } from '../edition/edition';
import { renderOverComposition, settled, wordIds } from '../hook-test/test-support';
import { useDeleteUndoToast } from './collection-undo';

const { toasts } = editionStrings.collections;

describe('the undo of a deleted Collection', () => {
  it('brings it back in the composition open at the tap, after a reopen', async () => {
    const { composition, hook, reopen } = await renderOverComposition(useDeleteUndoToast);
    const created = await composition.collections.create('Осінь', wordIds[0]);
    if (!created.ok) throw new Error('The Collection was refused');
    const deleted = await composition.collections.delete(created.collection.id);
    if (deleted === undefined) throw new Error('Nothing was deleted');
    await settled(() => {
      hook.result.current(deleted);
    });
    // An outside change (a sync pull, a Patch) reopens the composition in the toast's seconds.
    const after = await reopen();

    await settled(() => fireEvent.press(screen.getByRole('button', { name: toasts.undo })));

    expect(after.collections.list.map(({ name }) => name)).toEqual(['Осінь']);
    expect(after.collections.has(created.collection.id, wordIds[0])).toBe(true);
  });
});
