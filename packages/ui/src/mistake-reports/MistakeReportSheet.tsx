import { REPORT_COMMENT_LENGTH, type EntryMistakeType } from '@slovo/contracts';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { BottomSheet } from '../primitives/BottomSheet';
import { Button } from '../primitives/Button';
import { ChoiceMark } from '../primitives/ChoiceMark';
import { SheetTitle } from '../primitives/SheetParts';
import { WholeWordsText } from '../primitives/WholeWordsText';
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
} from '../tokens';
import { useTextScale } from '../text-scale';

/** The types of mistake in the order the sheet offers them. */
const TYPES: readonly EntryMistakeType[] = ['typo', 'stress', 'definition', 'other'];

/** The comment field stops growing at its four lines, at the reader's text size, and scrolls inside. */
function fieldMaxHeight(fontScale: number): number {
  const { lines, padding, border, maxFontScale } = mistakeReportField;
  const scale = fontScale > 1 ? Math.min(fontScale, maxFontScale) : 1;
  return typeRoles.fieldText.lineHeight * scale * lines + padding * 2 + border * 2;
}

/** What the reader wrote in the sheet of an Entry's card: the type and the comment as typed. */
export interface MistakeReportSheetDraft {
  readonly type: EntryMistakeType;
  readonly comment: string;
}

/** What the sheet reports, and what it hands `onSend` for it. */
type MistakeReportSheetAbout =
  | {
      /** An Entry's card: the type chosen and the comment. */
      about?: 'entry';
      onSend: (draft: MistakeReportSheetDraft) => void;
    }
  | {
      /** The options of a pick Round: the comment alone. */
      about: 'options';
      onSend: (draft: { readonly comment: string }) => void;
    };

/**
 * The sheet of «Повідомити про помилку»: the type of the mistake,
 * one of four and required; «Коментар (необовʼязково)», for «Інше»
 * «Коментар (обовʼязково)», with a counter that stops at 500 characters; and «Надіслати», disabled until a type is chosen,
 * and for «Інше» until the comment says something. «Надіслати» hands the
 * draft to `onSend` and the sheet starts afresh; a tap on the scrim, a drag on
 * its top and VoiceOver's escape gesture ask `onClose`, and keep what was
 * written. With the keyboard up the field stops at four lines and scrolls,
 * its return key «Готово» closes the keyboard, as do a drag of the sheet and
 * a tap on a type, and «Надіслати» stays below the content that scrolls, so
 * it is never out of reach. The title stays above the content that scrolls.
 * Once the keyboard is up or down again, the content scrolls to its end, so the field and what is typed in it stay on screen. The caller turns `visible` off in both callbacks. Needs a
 * `SafeAreaProvider` above it.
 *
 * `about="options"` makes it the sheet of «Погане питання?» of a pick Round
 * (ticket #2697): «Що не так із варіантами?», no type to choose, the comment
 * optional and «Надіслати» on at once; it hands `onSend` the comment alone.
 */
export function MistakeReportSheet(
  props: {
    visible: boolean;
    onClose: () => void;
    testID?: string;
  } & MistakeReportSheetAbout,
) {
  const { visible, onClose, testID = 'mistake-report' } = props;
  const about = props.about ?? 'entry';
  const tokens = useTokens();
  const fontScale = useTextScale();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const sheet = strings.mistakeReport;
  const [chosenType, setType] = useState<EntryMistakeType | undefined>(undefined);
  const type = about === 'options' ? 'options' : chosenType;
  const [comment, setComment] = useState('');
  const ready = type !== undefined && (type !== 'other' || comment.trim() !== '');
  const scroll = useRef<ScrollViewInstance>(null);
  // The comment is the sheet's only field, so the keyboard is up for it alone.
  // The sheet shrinks above the keyboard after the system's own scroll to the
  // field, which then leaves the field below the fold; scroll once it settles.
  // A drag that closes the keyboard scrolls the content up as the sheet grows
  // back, which left the field under «Надіслати» (QA 10.12): scroll then too.
  useEffect(() => {
    if (!visible) return undefined;
    const toField = () => {
      scroll.current?.scrollToEnd({ animated: true });
    };
    const listeners = [
      Keyboard.addListener('keyboardDidShow', toField),
      Keyboard.addListener('keyboardDidHide', toField),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, [visible]);
  // «Інше» takes a comment, so the field says so rather than «необовʼязково» (QA 10.12).
  const commentLabel = type === 'other' ? sheet.commentRequired : sheet.comment;

  return (
    <BottomSheet visible={visible} onClose={onClose} testID={testID}>
      {/* Above the scroll, so the title stays in sight while the keyboard is up, and on one line
          on every phone: «ПОВІДОМИТИ ПРО ПОМИЛКУ» wrapped even on the largest (QA 10.12). */}
      <SheetTitle oneLine>{about === 'options' ? sheet.roundTitle : sheet.action}</SheetTitle>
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
        {about === 'options' ? null : (
          <View accessibilityRole="radiogroup">
            {TYPES.map((key, index) => {
              const chosen = key === type;
              return (
                <Pressable
                  key={key}
                  testID={`${testID}-type-${key}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={sheet.types[key]}
                  {...voice}
                  onPress={() => {
                    Keyboard.dismiss();
                    setType(key);
                  }}
                  style={[
                    styles.row,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.line,
                    },
                  ]}
                >
                  <ChoiceMark kind="radio" on={chosen} />
                  {/* At the largest text size a long word, «Друкарська», shrinks to the row
                    rather than break inside it (#2257). */}
                  <View style={styles.type}>
                    <WholeWordsText
                      {...roleTextSize('rowLabel')}
                      {...voice}
                      text={sheet.types[key]}
                      typeRole="rowLabel"
                      style={[typeStyle('rowLabel', tokens), { color: colors.ink }]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        <View style={[styles.comment, about === 'options' && styles.commentAlone]}>
          <View style={styles.commentHeader}>
            {/* The field below says the same name to VoiceOver, so this line is not read twice. */}
            <Text
              {...roleTextSize('fieldLabel')}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                typeStyle('fieldLabel', tokens),
                styles.commentLabel,
                { color: colors.muted },
              ]}
            >
              {commentLabel}
            </Text>
            <Text
              {...roleTextSize('fieldLabel')}
              testID={`${testID}-count`}
              accessibilityLabel={fill(sheet.commentCount, {
                count: String(comment.length),
                max: String(REPORT_COMMENT_LENGTH),
              })}
              {...voice}
              style={[typeStyle('fieldLabel', tokens), { color: colors.muted }]}
            >
              {`${String(comment.length)}/${String(REPORT_COMMENT_LENGTH)}`}
            </Text>
          </View>
          <TextInput
            {...roleTextSize('fieldText')}
            testID={`${testID}-comment`}
            accessibilityLabel={commentLabel}
            {...voice}
            value={comment}
            onChangeText={setComment}
            maxLength={REPORT_COMMENT_LENGTH}
            multiline
            numberOfLines={mistakeReportField.lines}
            scrollEnabled
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            autoCapitalize="sentences"
            selectionColor={colors.accent}
            style={[
              // At a large text size the field takes its four lines at once: a multiline field
              // that grew to its text after the sheet's first layout grew the sheet a second
              // time, seconds after it opened (#2257).
              { maxHeight: fieldMaxHeight(fontScale) },
              fontScale > STACK_AT_FONT_SCALE && { height: fieldMaxHeight(fontScale) },
              paddedTypeStyle('fieldText', tokens),
              styles.field,
              {
                backgroundColor: colors.surface,
                borderColor: colors.line,
                borderRadius: radii.button,
                color: colors.ink,
              },
            ]}
          />
        </View>
      </ScrollView>
      <Button
        testID={`${testID}-send`}
        label={sheet.send}
        disabled={!ready}
        onPress={() => {
          if (!ready) return;
          if (props.about === 'options') props.onSend({ comment });
          else if (chosenType !== undefined) props.onSend({ type: chosenType, comment });
          setType(undefined);
          setComment('');
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // Shrinks to leave «Надіслати» on screen above the keyboard.
  scroll: { flexGrow: 0, flexShrink: 1 },
  // The sheet's own gap, which its children had before they scrolled.
  content: { gap: sheetLayout.gap },
  row: {
    minHeight: sheetLayout.rowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingVertical: space[2],
  },
  type: { flex: 1 },
  comment: { marginTop: space[3], gap: space[2] },
  // With no types above it, the field starts right under the title.
  commentAlone: { marginTop: 0 },
  commentHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  // At the largest text size the label wraps, so the counter beside it stays whole.
  commentLabel: { flexShrink: 1 },
  field: {
    minHeight: minTouchTarget * 2,
    borderWidth: mistakeReportField.border,
    paddingHorizontal: space[4],
    paddingTop: mistakeReportField.padding,
    paddingBottom: mistakeReportField.padding,
    textAlignVertical: 'top',
  },
});
