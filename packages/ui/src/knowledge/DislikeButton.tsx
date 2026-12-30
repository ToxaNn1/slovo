import { ActionIcon, ActionTile } from '../primitives/ActionTile';
import { fill, useEdition } from '../providers/EditionProvider';

/** A thumbs-down on a 24-point grid: the hand, and the cuff it hangs from. */
const DISLIKE_ICON = {
  outline:
    'M15.5 3.5H6.8a2 2 0 0 0-2 1.6l-1.5 7.2a2 2 0 0 0 2 2.4h4.3l-.8 3.9a1.7 1.7 0 0 0 3.1 1.2l3.6-5.8z',
  inner: 'M15.5 3.5h4.5v10.5h-4.5z',
};

/**
 * The «Не подобається» action of an Entry card's corner: a thumbs-down
 * whose one tap hides this Entry, with no sheet. On a Hidden Entry it is
 * filled as the heart of a Favorite is, and a tap shows the Entry again.
 * VoiceOver reads what a tap will do, and a Hidden Entry as selected.
 */
export function DislikeButton({
  hiddenTitle,
  onPress,
  testID = 'dislike-button',
}: {
  /** The title of the Entry while it is Hidden, with no Stress marks; none while it is not. */
  hiddenTitle?: string | undefined;
  onPress: () => void;
  testID?: string;
}) {
  const { strings } = useEdition();
  const label = strings.hiding.dislike;
  return (
    <ActionTile
      label={label}
      accessibilityLabel={
        hiddenTitle === undefined ? label : fill(strings.hidden.showLabel, { title: hiddenTitle })
      }
      mark={hiddenTitle === undefined ? 'none' : 'favorite'}
      onPress={onPress}
      testID={testID}
      icon={(look) => <ActionIcon paths={DISLIKE_ICON} look={look} />}
    />
  );
}
