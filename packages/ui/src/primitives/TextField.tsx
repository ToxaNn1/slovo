import { useEffect, type Ref } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTextScale } from '../text-scale';
import {
  oneLineBreakMode,
  paddedTypeStyle,
  roleSize,
  space,
  textFieldDrawing,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useTokens } from '../providers/TokensProvider';

/**
 * A text field under its label, with the problem of what was typed, if any,
 * in one line under it, which VoiceOver announces each time it shows. While
 * its request is on the way it shows a spinner and takes no typing.
 */
export function TextField({
  label,
  value,
  onChangeText,
  problem,
  problemCause,
  busy = false,
  editable = true,
  labelInside = false,
  multiline = false,
  ref,
  testID,
  ...input
}: {
  /** The label over the field, which VoiceOver reads as its name. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Why what was typed didn't do what the reader asked, in the Edition's words. */
  problem?: string | undefined;
  /** What the problem came with, such as the state it is part of: a new one announces the same problem again. */
  problemCause?: unknown;
  /** Whether the request of what was typed is on the way. */
  busy?: boolean | undefined;
  editable?: boolean;
  /** Whether the label stands in the empty field instead of over it, as in a sheet over the keyboard. */
  labelInside?: boolean;
  /** Whether the field takes several lines: it opens taller and grows with its text up to four lines, then scrolls inside. */
  multiline?: boolean;
  /** The field itself, for the field before it to move the focus here. */
  ref?: Ref<TextInputInstance>;
  testID: string;
} & Pick<
  TextInputProps,
  | 'autoComplete'
  | 'keyboardType'
  | 'maxLength'
  | 'onSubmitEditing'
  | 'returnKeyType'
  | 'submitBehavior'
  | 'textContentType'
>) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const tallest = roleSize('fieldText').lineHeight * useTextScale() * textFieldDrawing.tallLines;
  return (
    <View style={styles.field}>
      {!labelInside && (
        <Text
          {...roleTextSize('fieldLabel')}
          {...voice}
          style={[typeStyle('fieldLabel', tokens), { color: colors.muted }]}
        >
          {label}
        </Text>
      )}
      <View
        style={[
          styles.box,
          multiline && styles.tallBox,
          {
            backgroundColor: editable ? colors.surface : colors.surfaceSunken,
            borderColor: problem === undefined ? colors.line : colors.accent,
          },
        ]}
      >
        <TextInput
          {...roleTextSize('fieldText')}
          testID={testID}
          accessibilityLabel={label}
          accessibilityState={{ busy, disabled: !editable }}
          {...voice}
          {...input}
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          editable={editable && !busy}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          multiline={multiline}
          {...(!multiline && { lineBreakModeIOS: oneLineBreakMode })}
          {...(labelInside && { placeholder: label })}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          style={[
            paddedTypeStyle('fieldText', tokens),
            styles.input,
            multiline && [styles.tallInput, { maxHeight: tallest }],
            { color: colors.ink },
          ]}
        />
        {busy && <ActivityIndicator color={colors.muted} />}
      </View>
      <ProblemLine testID={`${testID}-problem`} problem={problem} cause={problemCause} />
    </View>
  );
}

/**
 * The one line that says why the last request didn't do what the reader
 * asked, under its field or its buttons, which VoiceOver announces each time
 * it shows. Without a problem it draws nothing.
 */
export function ProblemLine({
  problem,
  cause,
  testID,
}: {
  problem: string | undefined;
  /**
   * What the problem came with, such as the state it is part of: a new one
   * announces the same problem again, as when a second try meets it at once.
   */
  cause?: unknown;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();

  useEffect(() => {
    if (problem !== undefined) AccessibilityInfo.announceForAccessibility(problem);
  }, [problem, cause]);

  if (problem === undefined) return null;
  return (
    <Text
      {...roleTextSize('fieldProblem')}
      testID={testID}
      {...voice}
      style={[typeStyle('fieldProblem', tokens), { color: colors.accentText }]}
    >
      {problem}
    </Text>
  );
}

const styles = StyleSheet.create({
  field: { gap: space[2] },
  box: {
    minHeight: textFieldDrawing.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    borderWidth: textFieldDrawing.border,
    borderRadius: textFieldDrawing.radius,
  },
  tallBox: { minHeight: textFieldDrawing.tallHeight, paddingVertical: space[3] },
  // Android's own padding would move the text off the middle of the box.
  input: { flex: 1, alignSelf: 'stretch', paddingVertical: 0 },
  tallInput: { textAlignVertical: 'top' },
});
