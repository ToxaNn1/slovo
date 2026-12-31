import type { EntryMenuPin } from '@slovo/ui';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { useEditionInEffect } from '../edition/remote-switches';
import { writeDeviceWidgetSnapshot } from './device-widget-snapshot';
import { togglePinnedWord } from './pinned-word';

/**
 * The Pinned Word item of an Entry's «⋯» sheet, «Закріпити на віджеті» or
 * «Відкріпити»: there only on iOS, until Android's widget has its look (#2834), while `widgetPin` is on in effect, and once the
 * sheet has read, each time it opens, whether this Entry is pinned now.
 */
export function usePinnedWordItem(entryId: string, open: boolean): EntryMenuPin | undefined {
  const on = useEditionInEffect().isFeatureEnabled('widgetPin') && Platform.OS === 'ios';
  const composition = useComposition();
  const [known, setKnown] = useState<{ entryId: string; pinned: boolean }>();
  useEffect(() => {
    if (!on || !open) return;
    let live = true;
    composition.widget
      .pinned()
      .then((pinned) => {
        if (live) setKnown({ entryId, pinned: pinned?.entryId === entryId });
      })
      .catch((error: unknown) => {
        logError('Could not read the Pinned Word', error);
      });
    return () => {
      live = false;
    };
  }, [composition, entryId, on, open]);
  if (!on || known?.entryId !== entryId) return undefined;
  const { widget } = composition;
  return {
    pinned: known.pinned,
    onPress: () => {
      togglePinnedWord(widget, entryId, () => {
        writeDeviceWidgetSnapshot(widget);
      })
        .then((pinned) => {
          setKnown({ entryId, pinned });
        })
        .catch((error: unknown) => {
          logError('Could not pin the Word to the widget', error);
        });
    },
  };
}
