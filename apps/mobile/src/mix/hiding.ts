import { entryCardTitle, type AnyEntryCard } from '@slovo/core';
import type { HideChoiceRow, HideChoiceSheet } from '@slovo/ui';
import { useRef, useState, type ComponentProps } from 'react';

import { useComposition } from '../composition';
import { editionStrings } from '../edition/edition';
import { useSubscribed } from '../opening';
import { useUndoableChange } from '../undo';
import { useHiddenShow } from './hidden';
import { hideChoice, hideToast, type HideChoiceOption } from './hide-choice';

/** An option of the hide choice that hides something when chosen. */
type ChoosableOption = Exclude<HideChoiceOption, { readonly kind: 'last-category' }>;

const { hiding: strings } = editionStrings;

/** How long after a tap on «Не подобається» the next one counts as a tap of its own. */
const DISLIKE_HOLD_MS = 400;

/** Tells whether a tap is one of its own: the second of a double one never takes back what the first did. */
function useOwnTap(): () => boolean {
  const tappedAt = useRef(-Infinity);
  return () => {
    const now = performance.now();
    if (now - tappedAt.current < DISLIKE_HOLD_MS) return false;
    tappedAt.current = now;
    return true;
  };
}

/**
 * The hide button's tap for one card, and the props of the hide choice sheet
 * it opens: «hide this Entry», on a Word card «hide its Category», on a
 * Correction card «hide its Category» and «hide Corrections», on an Idiom
 * card «hide Idioms», on a Synonym Row or a Tip card «hide» its kind (each
 * while the Edition in effect turns its kind on), and cancel. Each option
 * hides what it names and shows the undo toast, whose undo restores the Entry
 * or puts the Category or the kind back in the Mix, in the composition open
 * at the tap. The Feed follows the Core at once: it drops the cards and puts
 * them back on undo. An Entry hidden already stays as it is, with nothing to
 * undo. `dislike`, the card's «Не подобається» button, hides this Entry in
 * one tap, with no sheet and the same undo toast; while the Entry is Hidden,
 * which `hidden` tells, it shows the Entry again, as the Hidden screen does.
 */
export function useHide(card: AnyEntryCard): {
  open: () => void;
  dislike: () => void;
  hidden: boolean;
  choice: ComponentProps<typeof HideChoiceSheet>;
} {
  const composition = useComposition();
  const change = useUndoableChange();
  const show = useHiddenShow();
  const hidden = useSubscribed(composition.hiddenEntries, (entries) => entries.has(card.entryId));
  const [visible, setVisible] = useState(false);
  const isOwnTap = useOwnTap();
  const [options, setOptions] = useState<readonly HideChoiceOption[]>([]);

  /** The sheet's row of an option: the last Category is offered, dimmed, in the place of a Category. */
  function rowOf(option: HideChoiceOption): HideChoiceRow {
    if (option.kind === 'last-category') {
      return { key: 'category', label: option.label, disabledHint: option.disabledHint };
    }
    return {
      key: option.kind,
      label: option.label,
      choose() {
        // The sheet is still on screen while it slides out: a second tap hides nothing more.
        if (!visible) return;
        setVisible(false);
        hide(option);
      },
    };
  }

  /** Hides what the option names and shows its undo toast. */
  function hide(option: ChoosableOption) {
    change({
      subject: 'the hide from the card',
      made: composition.hide(option.target),
      message: ({ changed }) => hideToast({ option, changed, strings }),
      undoLabel: strings.undo,
    });
  }

  return {
    open() {
      // Read when the sheet opens, so it follows every change of the Mix.
      setOptions(hideChoice({ card, mix: composition.mix, strings: editionStrings }));
      setVisible(true);
    },
    hidden,
    dislike() {
      if (!isOwnTap()) return;
      if (composition.hiddenEntries.has(card.entryId)) {
        const target = { kind: 'entry', entryId: card.entryId } as const;
        void show({ target, name: entryCardTitle(card) });
        return;
      }
      const options = hideChoice({ card, mix: composition.mix, strings: editionStrings });
      const entry = options.find((option) => option.kind === 'entry');
      if (entry !== undefined) hide(entry);
    },
    choice: {
      visible,
      title: editionStrings.knowledge.swipe.menu.hide,
      options: options.map(rowOf),
      cancelLabel: strings.choice.cancel,
      onCancel() {
        setVisible(false);
      },
    },
  };
}
