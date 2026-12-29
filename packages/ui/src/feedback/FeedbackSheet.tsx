import { FEEDBACK_TEXT_LENGTH, FeedbackEmailSchema, type FeedbackKind } from '@slovo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { BottomSheet } from '../primitives/BottomSheet';
import { Button } from '../primitives/Button';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { SheetTitle } from '../primitives/SheetParts';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  paddedTypeStyle,
  STACK_AT_FONT_SCALE,
  minTouchTarget,
  mistakeReportField,
  sheetLayout,
  space,
  typeRoles,
  typeStyle,
  roleTextSize,
  oneLineBreakMode,
} from '../tokens';
import { useTextScale } from '../text-scale';

/** The kinds in the order the form offers them; the first is chosen as it opens. */
const KINDS: readonly FeedbackKind[] = ['idea', 'bug', 'other'];

/** The text field stops growing at its four lines, at the reader's text size, and scrolls inside. */
function fieldMaxHeight(fontScale: number): number {
  const { lines, padding, border, maxFontScale } = mistakeReportField;
  const scale = fontScale > 1 ? Math.min(fontScale, maxFontScale) : 1;
  return typeRoles.fieldText.lineHeight * scale * lines + padding * 2 + border * 2;
}

/** What the reader wrote in the form: the kind, the text and the reply email as typed. */
export interface FeedbackSheetDraft {
  readonly kind: FeedbackKind;
  readonly text: string;
  readonly replyEmail: string;
}

/**
 * The form «Побажання» of Settings › «Допомога» (ADR 0245), a sheet like
 * the Mistake Report's: the kind, «Ідея», «Помилка» or «Інше», with «Ідея»
 * chosen; the text, required, with a counter that stops at 2000 characters;
 * the reply email, optional, with a line under it while it is no address; the
 * line that says the app version and the phone model go with it; and
 * «Надіслати», off until the text says something and the email is empty or
 * an address. «Надіслати» hands the draft to `onSend` once, however fast
 * it is tapped again, and the form starts afresh; an `onSend` that throws
 * leaves the form as written, to send again; a tap on the scrim, a drag on its top and VoiceOver's escape gesture
 * ask `onClose` and keep what was written. With the keyboard up the content
 * scrolls to the field typed in, and «Надіслати» stays below it. The caller turns
 * `visible` off in both callbacks. Needs a `SafeAreaProvider` above it.
 */
export function FeedbackSheet({
  visible,
  onSend,
  onClose,
  testID = 'feedback-sheet',
}: {
  visible: boolean;
  onSend: (draft: FeedbackSheetDraft) => void;
  onClose: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const fontScale = useTextScale();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const form = strings.feedback;
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [text, setText] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  /** Whether «Надіслати» handed this text to `onSend`; the cleared form lets it go again. */
  const sent = useRef(false);
  useEffect(() => {
    sent.current = false;
  }, [text]);
  const emailWrong = !FeedbackEmailSchema.safeParse(replyEmail).success;
  const ready = text.trim() !== '' && !emailWrong;
  const scroll = useRef<ScrollViewInstance>(null);
  const inText = useRef(false);
  const textTop = useRef(0);
  // As in the Mistake Report's sheet: once the keyboard settles, up or down,
  // the field typed in would sit below the fold of the shrunk sheet. The end
  // shows the email; on the smallest phone the text is above it, out of sight.
  const toField = useCallback(() => {
    if (inText.current) scroll.current?.scrollTo({ y: textTop.current, animated: true });
    else scroll.current?.scrollToEnd({ animated: true });
  }, []);
  useEffect(() => {
    if (!visible) return undefined;
    const listeners = [
      Keyboard.addListener('keyboardDidShow', toField),
      Keyboard.addListener('keyboardDidHide', toField),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, [visible, toField]);

  const fieldStyle = [
    paddedTypeStyle('fieldText', tokens),
    styles.field,
    {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderRadius: radii.button,
      color: colors.ink,
    },
  ];
  const labelStyle = [typeStyle('fieldLabel', tokens), { color: colors.muted }];

  return (
    <BottomSheet visible={visible} onClose={onClose} testID={testID}>
      <SheetTitle numberOfLines={1}>{form.title}</SheetTitle>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={scroll}
        testID={`${testID}-content`}
        bounces={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <Text
          {...roleTextSize('sub')}
          {...voice}
          style={[typeStyle('sub', tokens), { color: colors.ink }]}
        >
          {form.intro}
        </Text>
        <SegmentedControl
          accessibilityLabel={form.about}
          segments={KINDS.map((value) => ({
            value,
            label: form.kinds[value],
            testID: `${testID}-kind-${value}`,
          }))}
          selected={kind}
          onSelect={(value) => {
            Keyboard.dismiss();
            setKind(value);
          }}
        />
        <View
          testID={`${testID}-text-group`}
          style={styles.group}
          onLayout={({ nativeEvent }) => {
            textTop.current = nativeEvent.layout.y;
          }}
        >
          <View style={styles.header}>
            {/* The field says the same name to VoiceOver, so this line is not read twice. */}
            <Text
              {...roleTextSize('fieldLabel')}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={labelStyle}
            >
              {form.text}
            </Text>
            <Text
              {...roleTextSize('fieldLabel')}
              accessibilityLabel={fill(form.textCount, {
                count: String(text.length),
                max: String(FEEDBACK_TEXT_LENGTH),
              })}
              {...voice}
              style={labelStyle}
            >
              {`${String(text.length)}/${String(FEEDBACK_TEXT_LENGTH)}`}
            </Text>
          </View>
          <TextInput
            {...roleTextSize('fieldText')}
            testID={`${testID}-text`}
            accessibilityLabel={form.text}
            {...voice}
            value={text}
            onChangeText={setText}
            onFocus={() => {
              inText.current = true;
              toField();
            }}
            onBlur={() => {
              inText.current = false;
            }}
            maxLength={FEEDBACK_TEXT_LENGTH}
            multiline
            numberOfLines={mistakeReportField.lines}
            scrollEnabled
            autoCapitalize="sentences"
            selectionColor={colors.accent}
            style={[
              // As in the Mistake Report's sheet: at a large text size the field takes its
              // four lines at once, so the sheet doesn't grow a second time.
              { maxHeight: fieldMaxHeight(fontScale) },
              fontScale > STACK_AT_FONT_SCALE && { height: fieldMaxHeight(fontScale) },
              ...fieldStyle,
              styles.textField,
            ]}
          />
        </View>
        <View style={styles.group}>
          <Text
            {...roleTextSize('fieldLabel')}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={labelStyle}
          >
            {form.email}
          </Text>
          <TextInput
            {...roleTextSize('fieldText')}
            testID={`${testID}-email`}
            lineBreakModeIOS={oneLineBreakMode}
            accessibilityLabel={form.email}
            accessibilityHint={emailWrong ? form.emailInvalid : undefined}
            {...voice}
            value={replyEmail}
            onChangeText={setReplyEmail}
            placeholder={form.emailPlaceholder}
            placeholderTextColor={colors.muted}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            selectionColor={colors.accent}
            style={[fieldStyle, styles.emailField]}
          />
          {emailWrong ? (
            <Text
              {...roleTextSize('fieldProblem')}
              {...voice}
              style={[typeStyle('fieldProblem', tokens), { color: colors.accentText }]}
            >
              {form.emailInvalid}
            </Text>
          ) : null}
        </View>
        <Text
          {...roleTextSize('fieldLabel')}
          {...voice}
          style={[typeStyle('fieldLabel', tokens), { color: colors.muted }]}
        >
          {form.attached}
        </Text>
      </ScrollView>
      <Button
        testID={`${testID}-send`}
        label={form.send}
        disabled={!ready}
        onPress={() => {
          // A second tap before the form re-renders sees the same `ready`: the ref holds it back.
          if (!ready || sent.current) return;
          sent.current = true;
          try {
            onSend({ kind, text, replyEmail });
          } catch (error) {
            // Nothing went out: the form stays as written, to send again.
            console.error('Could not send the Feedback', error);
            sent.current = false;
            return;
          }
          setKind('idea');
          setText('');
          setReplyEmail('');
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // Shrinks to leave «Надіслати» on screen above the keyboard.
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: sheetLayout.gap },
  group: { gap: space[2] },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  field: {
    minHeight: minTouchTarget,
    borderWidth: mistakeReportField.border,
    paddingHorizontal: space[4],
    paddingTop: mistakeReportField.padding,
    paddingBottom: mistakeReportField.padding,
    textAlignVertical: 'top',
  },
  // The text takes two lines at least; the email one.
  textField: { minHeight: minTouchTarget * 2 },
  emailField: { textAlignVertical: 'center' },
});
