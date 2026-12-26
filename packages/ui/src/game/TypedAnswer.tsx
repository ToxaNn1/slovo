import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import {
  minTouchTarget,
  roundLayout,
  space,
  typedAnswerLayout,
  typeStyle,
  roleTextSize,
  oneLineBreakMode,
} from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';

/**
 * One place of the Word to type, in order: an apostrophe or a hyphen, which
 * stays in place and is never a blank, or a letter's blank, with its letter
 * once it is open.
 */
export type TypedAnswerBlank = { readonly mark: string } | { readonly letter?: string };

/**
 * A typed Round's answer: the Word's blanks, if the Round shows them, a text
 * field and its submit button, and «Відкрити літеру» if the Round offers it,
 * which opens no letter once one is left. The screen keeps what is typed and
 * which letters are open (the Core decides them) and passes the texts.
 * On the ground (board g3) the field takes a thick ink frame on the tile
 * and the submit button the ink tile.
 */
export function TypedAnswer({
  value,
  onChangeText,
  onSubmit,
  blanks,
  judged,
  onOpenLetter,
  texts,
  testID,
}: {
  value: string;
  onChangeText: (text: string) => void;
  /** Called with something besides spaces typed, by the button or the keyboard's return key. */
  onSubmit: () => void;
  /** The Word's places, in order; no blanks are shown without them. */
  blanks?: readonly TypedAnswerBlank[] | undefined;
  /**
   * How the answer was judged, once it is given: the field keeps it and takes no more typing, and
   * the buttons go dim, so none looks as if it still checks (app pass 07.12, B-13). A right one
   * turns the field red as a right option, since no banner says it (owner 26.12).
   */
  judged?: 'right' | 'wrong' | undefined;
  /** Opens one more letter; no «Відкрити літеру» without it. */
  onOpenLetter?: (() => void) | undefined;
  /** The Edition's texts. */
  texts: {
    /** The field's placeholder, which VoiceOver reads as its name. */
    label: string;
    submit: string;
    /** «Відкрити літеру». */
    openLetter: string;
    /** What VoiceOver reads for a blank: its place among the letters from 0, and its letter once open. */
    blankLabel: (place: number, letter: string | undefined) => string;
  };
  testID: string;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  const keyInk = useSchemeColors('light').ink;
  const answered = judged !== undefined;
  const right = judged === 'right';
  const typed = value.trim() !== '';
  const closed = blanks?.filter((blank) => !('mark' in blank) && blank.letter === undefined);
  const submit = () => {
    if (typed && !answered) onSubmit();
  };

  return (
    <View style={styles.answer}>
      {blanks !== undefined && (
        <Blanks blanks={blanks} blankLabel={texts.blankLabel} testID={`${testID}-blanks`} />
      )}
      <View
        testID={`${testID}-box`}
        style={[
          styles.box,
          {
            backgroundColor: right ? colors.accent : colors.tile,
            borderColor: right ? colors.accentEdge : colors.ink,
            borderWidth: typedAnswerLayout.frame,
            borderRadius: radii.button,
          },
        ]}
      >
        <TextInput
          {...roleTextSize('typedAnswer')}
          testID={testID}
          lineBreakModeIOS={oneLineBreakMode}
          accessibilityLabel={texts.label}
          placeholder={texts.label}
          {...voice}
          value={value}
          editable={!answered}
          onChangeText={onChangeText}
          onSubmitEditing={submit}
          returnKeyType="done"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          style={[
            typeStyle('typedAnswer', tokens),
            styles.input,
            { color: right ? keyInk : colors.ink },
          ]}
        />
      </View>
      {onOpenLetter !== undefined && (
        <Button
          variant="neutral"
          label={texts.openLetter}
          onPress={onOpenLetter}
          disabled={answered || closed === undefined || closed.length <= 1}
          testID={`${testID}-open-letter`}
        />
      )}
      <Button
        variant="inverse"
        label={texts.submit}
        onPress={submit}
        disabled={answered || !typed}
        testID={`${testID}-submit`}
      />
    </View>
  );
}

/** The Word's blanks in a row, each letter's read by VoiceOver with its place; a mark is skipped. */
function Blanks({
  blanks,
  blankLabel,
  testID,
}: {
  blanks: readonly TypedAnswerBlank[];
  blankLabel: (place: number, letter: string | undefined) => string;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const letterStyle = [typeStyle('blankLetter', tokens), styles.letter, { color: colors.ink }];
  return (
    <View testID={testID} style={styles.blanks}>
      {placeBlanks(blanks).map((blank, index) => {
        if ('mark' in blank)
          return (
            <Text
              {...roleTextSize('blankLetter')}
              key={index}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={letterStyle}
            >
              {blank.mark}
            </Text>
          );
        const label = blankLabel(blank.place, blank.letter);
        return (
          <View
            key={index}
            accessible
            accessibilityLabel={label}
            {...voice}
            style={[styles.blank, { borderBottomColor: colors.ink }]}
          >
            <Text {...roleTextSize('blankLetter')} style={letterStyle}>
              {blank.letter ?? ' '}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Each letter blank with its place among the letters, so a mark takes no place. */
function placeBlanks(
  blanks: readonly TypedAnswerBlank[],
): ({ readonly mark: string } | { readonly letter?: string; readonly place: number })[] {
  let letters = 0;
  return blanks.map((blank) => ('mark' in blank ? blank : { ...blank, place: letters++ }));
}

const styles = StyleSheet.create({
  answer: { gap: roundLayout.gap },
  blanks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: roundLayout.tightGap,
    paddingVertical: space[2],
  },
  blank: {
    minWidth: typedAnswerLayout.blankWidth,
    alignItems: 'center',
    borderBottomWidth: typedAnswerLayout.blankLine,
  },
  letter: { textAlign: 'center' },
  box: {
    minHeight: minTouchTarget + space[2],
    justifyContent: 'center',
    paddingHorizontal: space[4],
    borderWidth: 1,
  },
  input: { alignSelf: 'stretch' },
});
