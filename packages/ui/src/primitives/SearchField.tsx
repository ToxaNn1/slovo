import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  oneLineBreakMode,
  minTouchTarget,
  paddedTypeStyle,
  searchFieldDrawing,
  typeStyle,
  roleTextSize,
} from '../tokens';

/** The slack around the clear button up to the smallest tap area. */
const CLEAR_HIT_SLOP = (minTouchTarget - searchFieldDrawing.clear) / 2;

/**
 * The search field of the Search screen (board 09, screen 78): a sunken box
 * with an ink border, a magnifier, the query with a red caret, and while there
 * is a query a button that clears it. VoiceOver names the field by `label`;
 * the empty box shows `placeholder`.
 */
export function SearchField({
  label,
  placeholder,
  value,
  onChangeText,
  testID,
  ...input
}: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  testID: string;
} & Pick<TextInputProps, 'onSubmitEditing' | 'returnKeyType'>) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  return (
    <View
      style={[
        styles.box,
        styles.field,
        { backgroundColor: colors.surfaceSunken, borderColor: colors.ink },
      ]}
    >
      <FieldMagnifier color={colors.ink} />
      <TextInput
        {...roleTextSize('searchText')}
        testID={testID}
        lineBreakModeIOS={oneLineBreakMode}
        accessibilityLabel={label}
        {...voice}
        {...input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        style={[paddedTypeStyle('searchText', tokens), styles.input, { color: colors.ink }]}
      />
      {value.length > 0 && (
        <Pressable
          testID={`${testID}-clear`}
          accessibilityRole="button"
          accessibilityLabel={strings.search.clear}
          {...voice}
          hitSlop={CLEAR_HIT_SLOP}
          onPress={() => {
            onChangeText('');
          }}
          style={[styles.clear, { backgroundColor: colors.ink }]}
        >
          <Svg
            width={searchFieldDrawing.clearIcon}
            height={searchFieldDrawing.clearIcon}
            viewBox="0 0 20 20"
          >
            <Polygon
              points="0,3 3,0 10,7 17,0 20,3 13,10 20,17 17,20 10,13 3,20 0,17 7,10"
              fill={colors.background}
            />
          </Svg>
        </Pressable>
      )}
    </View>
  );
}

/**
 * The search field's look as a link: the sunken box with the magnifier and
 * `label` as its placeholder, which opens Search when tapped.
 */
export function SearchLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="search"
      accessibilityLabel={label}
      {...voice}
      onPress={onPress}
      style={[styles.box, { backgroundColor: colors.surfaceSunken }]}
    >
      <Magnifier color={colors.ink} />
      <Text
        {...roleTextSize('fieldText')}
        numberOfLines={1}
        style={[typeStyle('fieldText', tokens), styles.placeholder, { color: colors.muted }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Magnifier({ color }: { color: string }) {
  return (
    <Svg
      width={searchFieldDrawing.icon}
      height={searchFieldDrawing.icon}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={10} cy={10} r={7} fill="none" stroke={color} strokeWidth={3.5} />
      <Polygon points="15,17 18,14 24,20 21,23" fill={color} />
    </Svg>
  );
}

/** The Search screen field's magnifier, smaller and finer than the link's (board 09, screen 78). */
function FieldMagnifier({ color }: { color: string }) {
  return (
    <Svg
      width={searchFieldDrawing.fieldIcon}
      height={searchFieldDrawing.fieldIcon}
      viewBox="0 0 18 18"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={7.5} cy={7.5} r={5.5} fill="none" stroke={color} strokeWidth={2.5} />
      <Polygon points="11,13 13,11 18,16 16,18" fill={color} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  box: {
    height: searchFieldDrawing.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: searchFieldDrawing.gap,
    paddingHorizontal: searchFieldDrawing.paddingHorizontal,
    borderRadius: searchFieldDrawing.radius,
  },
  field: { borderWidth: searchFieldDrawing.border },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    // Android's own padding would move the text off the middle of the box.
    paddingVertical: 0,
  },
  placeholder: { flex: 1, minWidth: 0 },
  clear: {
    width: searchFieldDrawing.clear,
    height: searchFieldDrawing.clear,
    borderRadius: searchFieldDrawing.clearRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
