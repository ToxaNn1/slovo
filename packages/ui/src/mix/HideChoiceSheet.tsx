import { BottomSheet } from '../primitives/BottomSheet';
import { ActionMenuCancel, ActionMenuGroup, ActionMenuHeading } from '../primitives/ActionMenu';

/**
 * One way to hide on the hide choice sheet: it hides when chosen, or, with a
 * `disabledHint`, is offered dimmed with why it can't be chosen.
 */
export type HideChoiceRow = { readonly key: string; readonly label: string } & (
  | { readonly choose: () => void; readonly disabledHint?: never }
  | { readonly disabledHint: string; readonly choose?: never }
);

/**
 * The hide choice a card's hide button opens (board 03, «Меню «Не показувати»»):
 * a bottom sheet with a round top and a grabber, headed with `title` in
 * capitals when given, a grouped row per way to hide, in the order given, and
 * «Скасувати» last as plain grey text. A row with a `disabledHint` is dimmed and
 * takes no tap, with the hint under it, which VoiceOver reads as the row's
 * hint. A tap on a row chooses its option; «Скасувати», a tap on the scrim, a
 * drag on its top and VoiceOver's escape gesture ask `onCancel`. The caller
 * turns `visible` off in both.
 */
export function HideChoiceSheet({
  visible,
  title,
  options,
  cancelLabel,
  onCancel,
  testID = 'hide-choice',
}: {
  visible: boolean;
  /** The sheet's heading, such as «Не показувати», set in capitals. */
  title?: string | undefined;
  /** What the reader can hide, in the order shown. */
  options: readonly HideChoiceRow[];
  cancelLabel: string;
  onCancel: () => void;
  testID?: string;
}) {
  return (
    <BottomSheet visible={visible} onClose={onCancel} top="grabber" testID={testID}>
      {title !== undefined && <ActionMenuHeading uppercase>{title}</ActionMenuHeading>}
      <ActionMenuGroup
        role="hideRow"
        testID={testID}
        rows={options.map(({ key, label, disabledHint, choose }) => ({
          key,
          label,
          disabledHint,
          onPress: () => {
            choose?.();
          },
        }))}
      />
      <ActionMenuCancel label={cancelLabel} onPress={onCancel} testID={`${testID}-cancel`} />
    </BottomSheet>
  );
}
