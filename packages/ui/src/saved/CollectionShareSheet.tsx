import { Text } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { Button } from '../primitives/Button';
import { TitledSheet } from '../primitives/TitledSheet';
import { typeStyle, roleTextSize } from '../tokens';

/**
 * The share sheet of a Collection (board 09): «share a link» on the ink plate,
 * the line that the Collection is shared as it is now, with a `note` under it when
 * something in it stays behind, «copy the link» while it
 * is offered, the system Share as the second action, and the cancel button
 * last. It shows while `visible`; no Collection Link exists while it is open,
 * so it shows none: a tap on «copy» or «share» asks for one. While `busy`
 * names an action, that button turns busy and neither action takes a tap; the
 * cancel button still closes. The cancel button, a tap on the scrim, a drag on
 * its top and VoiceOver's escape gesture ask `onClose`; the caller turns
 * `visible` off when it closes, and `onDismissed` runs once the sheet has slid
 * away.
 */
export function CollectionShareSheet({
  visible,
  busy,
  copy,
  note,
  onCopy,
  onShare,
  onClose,
  onDismissed,
  testID,
}: {
  visible: boolean;
  /** The action whose Collection Link is on its way; both actions take no tap meanwhile. */
  busy?: 'copy' | 'share' | undefined;
  copy: { title: string; snapshot: string; copy: string; share: string; cancel: string };
  /** What the link leaves out, such as the reader's Own Words; none when it carries everything. */
  note?: string | undefined;
  /** Copies the link; without it the sheet keeps the system Share alone. */
  onCopy?: (() => void) | undefined;
  onShare: () => void;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const id = (part: string) => (testID === undefined ? undefined : `${testID}-${part}`);
  const asking = busy !== undefined;
  return (
    <TitledSheet
      visible={visible}
      title={copy.title}
      cancelLabel={copy.cancel}
      onClose={onClose}
      onDismissed={onDismissed}
      testID={testID}
    >
      {visible && (
        <>
          <Text
            {...roleTextSize('collectionSheetNote')}
            {...voice}
            style={[typeStyle('collectionSheetNote', tokens), { color: colors.muted }]}
          >
            {copy.snapshot}
          </Text>
          {note !== undefined && (
            <Text
              {...roleTextSize('collectionSheetNote')}
              {...voice}
              style={[typeStyle('collectionSheetNote', tokens), { color: colors.muted }]}
            >
              {note}
            </Text>
          )}
          {onCopy !== undefined && (
            <Button
              variant="inverse"
              label={copy.copy}
              busy={busy === 'copy'}
              disabled={asking}
              onPress={onCopy}
              testID={id('copy')}
            />
          )}
          <Button
            variant={onCopy === undefined ? 'inverse' : 'neutral'}
            label={copy.share}
            busy={busy === 'share'}
            disabled={asking}
            onPress={onShare}
            testID={id('share')}
          />
        </>
      )}
    </TitledSheet>
  );
}
