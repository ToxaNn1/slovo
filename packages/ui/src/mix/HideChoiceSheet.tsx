import { BottomSheet } from '../primitives/BottomSheet';
import { ActionMenuCancel, ActionMenuGroup, ActionMenuHeading } from '../primitives/ActionMenu';

/**
 * The hide choice a card's hide button opens (board 03, «Меню «Не показувати»»):
 * a bottom sheet with a round top and a grabber, headed with `title` in
 * capitals when given, a grouped row per way to hide, in the order given, and
 * «Скасувати» last as plain grey text. A row with a `disabledHint` is dimmed and
 * takes no tap, with the hint under it, which VoiceOver reads as the row's
 * hint. A tap on a row asks `onChoose` with its key; «Скасувати», a tap on the
 * scrim, a drag on its top and VoiceOver's escape gesture ask `onCancel`. The
 * caller turns `visible` off in both callbacks.
 */
export function HideChoiceSheet({
  visible,
  title,
  options,
  cancelLabel,
  onChoose,
  onCancel,
  testID = 'hide-choice',
}: {
  visible: boolean;
  /** The sheet's heading, such as «Не показувати», set in capitals. */
  title?: string | undefined;
  /** What the reader can hide, each with a key `onChoose` gets back. */
  options: readonly {
    readonly key: string;
    readonly label: string;
    /** Why the option can't be chosen; it is disabled while there is one. */
    readonly disabledHint?: string;
  }[];
  cancelLabel: string;
  onChoose: (key: string) => void;
  onCancel: () => void;
  testID?: string;
}) {
  return (
    <BottomSheet visible={visible} onClose={onCancel} top="grabber" testID={testID}>
      {title !== undefined && <ActionMenuHeading uppercase>{title}</ActionMenuHeading>}
      <ActionMenuGroup
        role="hideRow"
        testID={testID}
        rows={options.map(({ key, label, disabledHint }) => ({
          key,
          label,
          disabledHint,
          onPress: () => {
            onChoose(key);
          },
        }))}
      />
      <ActionMenuCancel label={cancelLabel} onPress={onCancel} testID={`${testID}-cancel`} />
    </BottomSheet>
  );
}
