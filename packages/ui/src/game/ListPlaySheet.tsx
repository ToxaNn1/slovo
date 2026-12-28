import { useId } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { useScrollMore } from '../primitives/ScrollMoreHint';
import { UnseenMeasure, useTextFit } from '../primitives/TextFit';
import { useEdition } from '../providers/EditionProvider';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  listPlay,
  pressedFade,
  roleAt,
  roleTextSize,
  roundShort,
  space,
  tightLineDrop,
  typeRoles,
  typeStyle,
  type TypeRole,
} from '../tokens';

/** A choice's sign: a few letters of the Edition's, or one of the sheet's drawings. */
export type ListPlaySign =
  { readonly letters: string } | { readonly drawing: 'cards' | 'bars' | 'quotes' };

/** One choice of the sheet: Flashcards or a Game Mode. */
export interface ListPlayChoice {
  readonly key: string;
  readonly title: string;
  /** Its one line under the name. */
  readonly line: string;
  readonly sign: ListPlaySign;
}

/** How big the rows are: `bigRow` while only a few choices stand in the sheet. */
type RowSize = 'row' | 'bigRow';

/**
 * The sheet «Грати» on a Collection, Favorites or History opens: a playbill
 * under the ink title plate, Flashcards first, each choice a large name over
 * its one line after its accent sign, and the outlined cancel button last. A
 * few choices stand bigger, seven show whole on iPhone SE, and more scroll
 * under a fade. A tap on a row asks for it; the cancel button, the scrim, a
 * drag on its top and VoiceOver's escape gesture ask `onCancel`.
 */
export function ListPlaySheet({
  visible,
  choices,
  onChoose,
  onCancel,
  onDismissed,
  testID = 'list-play',
}: {
  visible: boolean;
  choices: readonly ListPlayChoice[];
  onChoose: (key: string) => void;
  onCancel: () => void;
  onDismissed?: (() => void) | undefined;
  testID?: string;
}) {
  return (
    <BottomSheet visible={visible} onClose={onCancel} onDismissed={onDismissed} testID={testID}>
      <Playbill choices={choices} onChoose={onChoose} onCancel={onCancel} testID={testID} />
    </BottomSheet>
  );
}

/** What stands in the sheet, laid out for the height of the window. */
function Playbill({
  choices,
  onChoose,
  onCancel,
  testID,
}: {
  choices: readonly ListPlayChoice[];
  onChoose: (key: string) => void;
  onCancel: () => void;
  testID: string;
}) {
  const { strings } = useEdition();
  const { height, fontScale } = useWindowDimensions();
  const { overruns, onLayout, onContentSizeChange } = useScrollMore();
  const texts = strings.game.listPlay;
  const layout = height < roundShort.below ? listPlay.short : listPlay.tall;
  const size: RowSize = choices.length <= listPlay.bigUpTo ? 'bigRow' : 'row';
  const row = layout[size];
  return (
    <View
      style={[
        styles.playbill,
        // From the panel's side padding to the boards'.
        { gap: layout.gap, marginBottom: layout.under, marginHorizontal: layout.side - space[5] },
      ]}
    >
      <TitlePlate fontSize={layout.title}>{texts.title}</TitlePlate>
      {/* Out to the sheet's edges, so the scroll cuts no turned sign. */}
      <View style={[styles.list, { marginHorizontal: -layout.side }]}>
        <SheetScrollView
          testID={`${testID}-content`}
          // Larger text grows the rows, which then take all the room there is.
          style={{ maxHeight: fontScale > 1 ? undefined : layout.listMax }}
          contentContainerStyle={{
            paddingTop: layout.listTop,
            paddingBottom: row.listBottom,
            paddingHorizontal: layout.side,
          }}
          onLayout={onLayout}
          onContentSizeChange={onContentSizeChange}
        >
          {choices.map((choice) => (
            <ChoiceRow
              key={choice.key}
              choice={choice}
              size={size}
              height={row.height}
              nameSize={row.name}
              onPress={() => {
                onChoose(choice.key);
              }}
              testID={`${testID}-${choice.key}`}
            />
          ))}
        </SheetScrollView>
        {overruns && <ListFade testID={`${testID}-fade`} />}
      </View>
      <CancelButton
        label={texts.cancel}
        height={layout.cancelHeight}
        onPress={onCancel}
        testID={`${testID}-cancel`}
      />
    </View>
  );
}

/** iOS draws a word role's tight line high; this brings it back to the middle of its box. */
const levelled = (role: TypeRole) => ({
  transform: [{ translateY: Platform.OS === 'ios' ? tightLineDrop(role) : 0 }],
});

/** The sheet's title on its turned plate over the accent edge, read as a header. */
function TitlePlate({ children, fontSize }: { children: string; fontSize: number }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { size, lineHeight } = typeRoles.listPlayTitle;
  const edge = `${String(listPlay.plate.edge)}px`;
  return (
    <View
      style={[
        styles.plate,
        { backgroundColor: colors.ink, boxShadow: `${edge} ${edge} 0 ${colors.accent}` },
      ]}
    >
      <Text
        {...roleTextSize('listPlayTitle')}
        {...voice}
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[
          typeStyle('listPlayTitle', tokens),
          { fontSize, lineHeight: (lineHeight * fontSize) / size, color: colors.background },
          levelled('listPlayTitle'),
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

/**
 * A text kept whole on one line: measured first, and drawn at `fontSize` or
 * just small enough for its place, never cut and never broken.
 */
function OneLine({
  children,
  typeRole,
  fontSize,
  style,
  testID,
}: {
  children: string;
  typeRole: TypeRole;
  fontSize: number;
  style: StyleProp<TextStyle>;
  testID?: string;
}) {
  const tokens = useTokens();
  const { fontScale } = useWindowDimensions();
  // Measured anew at another size, text size or font, each of which changes its width.
  const face = typeStyle(typeRole, tokens);
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(
    [children, fontSize, fontScale, face.fontFamily].join('|'),
  );
  const drawnAt = (ratio: number) => [
    face,
    roleAt(typeRole, tokens, fontSize * ratio),
    { letterSpacing: (face.letterSpacing * fontSize * ratio) / typeRoles[typeRole].size },
  ];
  return (
    <View onLayout={onRoomLayout}>
      <Text
        {...roleTextSize(typeRole)}
        testID={testID}
        numberOfLines={1}
        style={[drawnAt(scale ?? 1), style, scale === undefined && styles.unsettled]}
      >
        {children}
      </Text>
      <UnseenMeasure>
        <Text
          {...roleTextSize(typeRole)}
          testID={testID === undefined ? undefined : `${testID}-measure`}
          onTextLayout={onMeasureLayout}
          style={drawnAt(1)}
        >
          {children}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

/** One choice of the playbill: its sign, its name over its one line, and the arrow. */
function ChoiceRow({
  choice: { title, line, sign },
  size,
  height,
  nameSize,
  onPress,
  testID,
}: {
  choice: ListPlayChoice;
  size: RowSize;
  height: number;
  nameSize: number;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { size: lineRole, lineHeight: lineLine } = typeRoles.listPlayLine;
  const lineSize = listPlay.line[size];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${line}`}
      {...voice}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { minHeight: height }, pressed && styles.pressed]}
    >
      <View style={styles.sign}>
        <Sign sign={sign} size={size} testID={`${testID}-sign`} />
      </View>
      <View style={styles.texts}>
        <OneLine typeRole="listPlayName" fontSize={nameSize} style={{ color: colors.ink }}>
          {title}
        </OneLine>
        <Text
          {...roleTextSize('listPlayLine')}
          style={[
            typeStyle('listPlayLine', tokens),
            {
              fontSize: lineSize,
              lineHeight: (lineLine * lineSize) / lineRole,
              color: colors.muted,
            },
          ]}
        >
          {line}
        </Text>
      </View>
      <Svg
        width={listPlay.chevron.size}
        height={listPlay.chevron.size}
        viewBox="0 0 24 24"
        accessible={false}
      >
        <Path
          d="M9 5l7 7-7 7"
          fill="none"
          stroke={colors.ink}
          strokeWidth={listPlay.chevron.stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

/** A choice's sign in the accent: its letters, shrunk to their place, or its drawing. */
function Sign({ sign, size, testID }: { sign: ListPlaySign; size: RowSize; testID: string }) {
  const tokens = useTokens();
  const { accent } = tokens.colors;
  if ('letters' in sign) {
    return (
      <OneLine
        typeRole="listPlaySign"
        fontSize={listPlay.sign.letters[size]}
        style={[styles.letters, { color: accent }]}
        testID={testID}
      >
        {sign.letters}
      </OneLine>
    );
  }
  const { width, height } = listPlay.sign.drawing[size];
  return (
    <Svg
      testID={testID}
      width={width}
      height={height}
      viewBox="0 0 50 40"
      accessible={false}
      style={styles.drawing}
    >
      {sign.drawing === 'cards' ? (
        <>
          <Path d="M20 5L42 9L37 36L15 32Z" fill={accent} />
          <Path d="M9 7L5 34" fill="none" stroke={accent} strokeWidth={6} />
        </>
      ) : (
        <Path
          d={
            sign.drawing === 'bars'
              ? 'M10 8H42M8 20H40M6 32H38'
              : 'M22 9L10 20L22 31M28 9L40 20L28 31'
          }
          fill="none"
          stroke={accent}
          strokeWidth={7.5}
          strokeLinejoin="miter"
        />
      )}
    </Svg>
  );
}

/** The foot of a list longer than its room, fading into the sheet; it takes no touches. */
function ListFade({ testID }: { testID: string }) {
  const { surface } = useTokens().colors;
  const gradient = useId();
  return (
    <View pointerEvents="none" testID={testID} style={styles.fade}>
      <Svg width="100%" height="100%" accessible={false}>
        <Defs>
          <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={surface} stopOpacity={0} />
            <Stop offset="1" stopColor={surface} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
      </Svg>
    </View>
  );
}

/** «Скасувати» in an ink outline. */
function CancelButton({
  label,
  height,
  onPress,
  testID,
}: {
  label: string;
  height: number;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { ink } = tokens.colors;
  const { voice } = useEdition();
  const sounds = useInterfaceSounds();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...voice}
      onPress={() => {
        sounds.play('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.cancel,
        { minHeight: height, borderColor: ink },
        pressed && styles.pressed,
      ]}
    >
      <Text
        {...roleTextSize('buttonLabel')}
        style={[typeStyle('buttonLabel', tokens), { color: ink }, levelled('buttonLabel')]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  playbill: { flexShrink: 1, marginTop: listPlay.top },
  plate: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingVertical: listPlay.plate.vertical,
    paddingHorizontal: listPlay.plate.horizontal,
    transform: [{ rotate: listPlay.plate.turn }],
  },
  list: { flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: listPlay.rowGap,
    paddingVertical: listPlay.rowPadding,
  },
  unsettled: { opacity: 0 },
  pressed: { opacity: pressedFade },
  sign: { width: listPlay.sign.width, transform: [{ rotate: listPlay.sign.turn }] },
  letters: { textAlign: 'center' },
  drawing: { alignSelf: 'center' },
  texts: { flex: 1, gap: listPlay.textGap },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: listPlay.fade },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: listPlay.cancel.border,
    borderRadius: listPlay.cancel.radius,
  },
});
