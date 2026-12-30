import type { CollectionShareRefusal } from '@slovo/core';
import { useOfflinePlate, useUndoToast } from '@slovo/ui';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Share } from 'react-native';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useCollectionList } from './collections';

const strings = editionStrings.collections.link;

/** What the toast says when a Collection is not shared: too many Entries, or that it failed. */
function refusalText(reason: Exclude<CollectionShareRefusal, 'offline'>): string {
  switch (reason) {
    case 'too-many-entries':
      return strings.tooManyEntries;
    case 'switched-off':
    case 'empty':
    case 'too-many-requests':
    case 'failed':
      return strings.failed;
  }
}

/**
 * Says why a Collection is not shared: no connection on the offline plate,
 * anything else in a toast. It needs an `UndoToastProvider` above it.
 */
function useSayRefused(): (reason: CollectionShareRefusal) => void {
  const showToast = useUndoToast();
  const showOffline = useOfflinePlate();
  return useCallback(
    (reason: CollectionShareRefusal) => {
      if (reason === 'offline') showOffline();
      else showToast({ message: refusalText(reason) });
    },
    [showToast, showOffline],
  );
}

/** The share sheet's action that asks for a Collection Link. */
type ShareAction = 'copy' | 'share';

/** What the share sheet of a Collection (board 09) takes from the screen that opens it. */
export interface CollectionShareSheetProps {
  readonly visible: boolean;
  readonly busy: ShareAction | undefined;
  readonly copy: (typeof editionStrings)['collections']['shareSheet'];
  /** That the Collection's Own Words stay out of the link, when it holds any. */
  readonly note: string | undefined;
  readonly onCopy: (() => void) | undefined;
  readonly onShare: () => void;
  readonly onClose: () => void;
  readonly onDismissed: () => void;
}

/**
 * «Поділитися посиланням» of board 09: whether it is offered, while
 * `collectionLinks` is on in effect, and `open`, which opens the share sheet of
 * a Collection at once and asks the backend for nothing. A Collection Link is
 * made only on the sheet's actions, one request at a time, over the
 * composition open at the tap: «Скопіювати посилання», while
 * `collectionLinkCopy` is on in effect, copies the new link with
 * `expo-clipboard` and says «Посилання скопійовано.»; «Поділитися» opens the
 * system share sheet with the message once the sheet has slid away (two modals
 * do not show together). While the link is on its way the tapped button is
 * busy. A refusal closes the sheet and says why, such as «Немає зʼєднання.
 * Спробуй пізніше.» on the offline plate. Closing the sheet drops a link still
 * on its way. It needs an `UndoToastProvider` above it.
 */
export function useCollectionShareSheet(): {
  available: boolean;
  /** Opens the share sheet of a Collection; no link is made until an action on it asks for one. */
  open: (collectionId: string) => void;
  sheet: CollectionShareSheetProps;
} {
  const sharing = useComposition().collectionSharing;
  const canCopy = useEditionInEffect().isFeatureEnabled('collectionLinkCopy');
  const showToast = useUndoToast();
  const sayRefused = useSayRefused();
  const latest = useRef(sharing);
  useEffect(() => {
    latest.current = sharing;
  }, [sharing]);
  /** The Collection whose share sheet is open. */
  const [opened, setOpened] = useState<string>();
  /** Kept from the last one opened, so the note stays drawn while the sheet slides away. */
  const [last, setLast] = useState<string>();
  const shown = useCollectionList().find(({ id }) => id === last);
  const [busy, setBusy] = useState<ShareAction>();
  /** The request on its way, read at the tap: a second tap before the render after the first asks nothing, and a closed sheet drops its answer. */
  const asking = useRef<object>(undefined);
  /** The message for the system share sheet, once the share sheet has slid away. */
  const toShare = useRef<string>(undefined);
  const close = useCallback(() => {
    asking.current = undefined;
    setBusy(undefined);
    setOpened(undefined);
  }, []);
  const open = useCallback((collectionId: string) => {
    asking.current = undefined;
    setBusy(undefined);
    setOpened(collectionId);
    setLast(collectionId);
  }, []);
  const ask = (action: ShareAction) => {
    if (opened === undefined || asking.current !== undefined) return;
    const request = {};
    asking.current = request;
    setBusy(action);
    void latest.current.share(opened, strings).then((made) => {
      if (asking.current !== request) return;
      close();
      if (!made.ok) {
        sayRefused(made.reason);
        return;
      }
      if (action === 'share') {
        toShare.current = made.message;
        return;
      }
      Clipboard.setStringAsync(made.url).then(
        () => {
          showToast({ look: 'plate', message: editionStrings.collections.toasts.copied });
        },
        (error: unknown) => {
          logError('Could not copy a Collection Link', error);
        },
      );
    });
  };
  return {
    available: sharing.available(),
    open,
    sheet: {
      visible: opened !== undefined,
      busy,
      copy: editionStrings.collections.shareSheet,
      note:
        shown !== undefined && shown.count > shown.entryCount
          ? editionStrings.ownWords.notShared
          : undefined,
      onCopy: canCopy
        ? () => {
            ask('copy');
          }
        : undefined,
      onShare: () => {
        ask('share');
      },
      onClose: close,
      onDismissed: () => {
        const message = toShare.current;
        toShare.current = undefined;
        if (message === undefined) return;
        Share.share({ message }).catch((error: unknown) => {
          logError('Could not open the share sheet for a Collection Link', error);
        });
      },
    },
  };
}
