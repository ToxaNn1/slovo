import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { RowChevron } from '../primitives/RowChevron';
import { rowActionProps, SwipeableRow, type RowAction } from '../primitives/SwipeableRow';
import { SegmentedControl, type Segment } from '../primitives/SegmentedControl';
import { Switch } from '../primitives/Switch';
import {
  minTouchTarget,
  onFill,
  settingsRowDrawing,
  space,
  STACK_AT_FONT_SCALE,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { useTokens } from '../providers/TokensProvider';
import { DigitText } from '../primitives/DigitText';

/**
 * A card that holds rows under one another, with a hairline between two rows,
 * under an optional title in the eyebrow role.
 */
export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  return (
    <View style={styles.titled}>
      {title !== undefined && (
        <Text
          {...roleTextSize('eyebrow')}
          accessibilityRole="header"
          {...voice}
          style={[styles.title, typeStyle('eyebrow', tokens), { color: colors.muted }]}
        >
          {title}
        </Text>
      )}
      <View
        style={[
          styles.group,
          { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: radii.card },
        ]}
      >
        {Children.toArray(children).map((row, index) => (
          // `toArray` keys each row by its own key, so a row shown or hidden keeps the others mounted.
          <Fragment key={isValidElement(row) ? row.key : index}>
            {index > 0 && <View style={[styles.divider, { backgroundColor: colors.line }]} />}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

/**
 * The icon of each Settings row, one per row, drawn in the design's
 * geometric, slanted style (design `SlovoApp`, `ICON`, and the tab icons of
 * `Icon`): filled polygons on a 100 × 100 box.
 */
const rowIcons = {
  /** SLOVO ID: a head over shoulders. */
  account: ['30,0 70,0 74,40 50,48 26,40', '8,58 92,54 100,100 0,100'],
  /** «Тема»: a hexagon, its left half filled, its right half drawn. */
  theme: [
    '25,0 50,0 50,100 25,100 0,50',
    '50,0 75,0 100,50 75,100 50,100 50,86 67,86 85,50 67,14 50,14',
  ],
  /** «Кольори»: a drop, its point up. */
  colors: ['50,0 68,28 82,48 88,64 84,80 72,94 50,100 28,94 16,80 12,64 18,48 32,28'],
  /** «Фон Стрічки»: a picture frame with a hill in it. */
  feedBackground: [
    '0,4 100,0 100,100 0,96 0,4 12,16 12,84 88,88 88,12 12,16',
    '20,78 44,40 58,58 68,48 80,80',
  ],
  /** «Музика Стрічки»: two notes under one beam. */
  feedMusic: [
    '28,14 94,0 94,76 80,79 80,30 42,38 42,90 28,93',
    '4,80 42,72 42,92 10,100',
    '56,66 94,58 94,78 62,86',
  ],
  /** «Менше руху»: a play shape stopped by a bar. */
  reduceMotion: ['0,10 60,50 0,90', '74,8 96,4 96,96 74,92'],
  /** «Розмір тексту»: a big letter and a small one. */
  textSize: ['0,100 30,4 50,4 76,100 56,100 40,40 20,100', '70,100 82,56 92,56 100,100'],
  /** «Звуки»: a speaker with two waves. */
  sounds: [
    '0,32 26,32 56,4 56,96 26,68 0,68',
    '68,32 80,28 80,72 68,68',
    '88,14 100,10 100,90 88,86',
  ],
  /** «Голос диктора»: a speech bubble. */
  narratorVoice: ['0,6 100,0 100,70 46,74 18,100 22,76 0,78'],
  /** «Вібрація»: a phone between two short bars. */
  vibration: ['30,0 70,4 70,100 30,96', '6,26 18,22 18,78 6,74', '82,22 94,26 94,74 82,78'],
  /** «Сповіщення»: a bell with its clapper. */
  notifications: [
    '40,0 60,0 62,10 80,22 84,68 100,82 0,82 16,68 20,22 38,10',
    '38,88 62,88 56,100 44,100',
  ],
  /** «Віджети»: four tiles. */
  widgets: [
    '0,4 44,0 44,44 0,48',
    '56,0 100,4 100,48 56,44',
    '0,56 44,52 44,96 0,100',
    '56,52 100,56 100,100 56,96',
  ],
  /** «Іконка застосунку»: a tile around SLOVO's slanted wedge. */
  appIcon: ['0,0 100,0 100,100 0,100 0,0 14,14 14,86 86,86 86,14 14,14', '28,40 72,30 72,72 28,62'],
  /** «Шпалери»: a phone with the slanted band at the bottom of its screen. */
  wallpaper: [
    '18,0 82,0 82,100 18,100 18,0 30,12 30,88 70,88 70,12 30,12',
    '30,70 70,58 70,88 30,88',
  ],
  /** «Ціль дня»: a flag on its pole. */
  dailyGoal: ['6,0 20,0 20,100 6,100', '20,4 100,14 78,34 100,56 20,50'],
  /** «Мій мікс»: three slanted bars of different lengths, as the Mix tab draws them. */
  myMix: ['0,8 100,0 100,24 0,32', '0,42 72,36 72,60 0,66', '0,76 100,68 100,92 0,100'],
  /** «Пройти тест рідкісності»: three bars rising. */
  rarityTest: [
    '0,68 24,64 24,100 0,100',
    '38,40 62,34 62,100 38,100',
    '76,10 100,4 100,100 76,100',
  ],
  /** «Відзнаки»: a medal on two ribbons. */
  badges: [
    '22,0 42,0 56,34 36,38',
    '58,0 78,0 64,38 44,34',
    '34,42 66,42 84,60 84,82 66,100 34,100 16,82 16,60',
  ],
  /** The gestures hint: an arrow both ways, as a swipe goes. */
  gesturesHint: ['0,50 30,18 30,38 70,38 70,18 100,50 70,82 70,62 30,62 30,82'],
  /** The questionnaire: three lines of a list, each with its box. */
  questionnaire: [
    '0,6 18,4 18,22 0,24',
    '28,4 100,0 100,16 28,20',
    '0,42 18,40 18,58 0,60',
    '28,40 100,36 100,52 28,56',
    '0,78 18,76 18,94 0,96',
    '28,76 100,72 100,88 28,92',
  ],
  /** The streak break: a bar broken in two. */
  streakBreak: ['0,36 48,30 38,72 0,76', '60,28 100,24 100,64 50,70'],
  /** «Без лічильників»: a bar struck through. */
  noCounters: ['6,40 94,34 94,58 6,64', '70,0 88,0 30,100 12,100'],
  /** The self-check: a tick. */
  selfCheck: ['0,52 16,38 38,60 84,6 100,20 38,88'],
  /** «Приховане»: a closed eye with its lashes. */
  hidden: [
    '0,36 50,60 100,36 100,52 50,78 0,52',
    '18,62 30,66 22,90 10,86',
    '44,76 56,76 56,100 44,100',
    '70,66 82,62 90,86 78,90',
  ],
  /** «Приватність»: a shield. */
  privacy: ['50,0 100,14 94,60 50,100 6,60 0,14'],
  /** «Статистика»: a line that rises and falls. */
  statistics: ['0,78 32,42 56,62 90,12 100,22 58,84 34,64 10,96'],
  /** The data export: an arrow down into a tray. */
  dataExport: [
    '40,0 60,0 60,36 80,36 50,68 20,36 40,36',
    '0,62 14,60 14,84 86,84 86,60 100,58 100,100 0,100',
  ],
  /** «Допомога»: a question mark, its hook and its dot. */
  help: [
    '8,0 92,0 92,52 62,58 62,72 38,72 38,38 70,34 70,18 30,18 30,32 8,32',
    '38,82 62,82 62,100 38,100',
  ],
  /** «Про застосунок»: the letter i. */
  about: ['38,0 62,0 62,22 38,22', '38,34 62,30 62,100 38,100'],
  /** The test profiles of a development build: a flask. */
  testProfile: ['32,0 68,0 64,8 64,40 100,100 0,100 36,40 36,8'],
  /** The clean test profile: an empty frame. */
  testClean: ['0,4 100,0 100,100 0,96 0,82 86,86 86,14 14,16 14,82 0,82'],
  /** A week of use: seven short bars. */
  testWeek: [
    '0,40 10,38 10,100 0,100',
    '15,30 25,28 25,100 15,100',
    '30,50 40,48 40,100 30,100',
    '45,20 55,18 55,100 45,100',
    '60,36 70,34 70,100 60,100',
    '75,12 85,10 85,100 75,100',
    '90,26 100,24 100,100 90,100',
  ],
  /** Half a year of use: a calendar page. */
  testHalfYear: [
    '0,14 100,8 100,100 0,100 0,40 86,36 86,86 14,86 14,40 0,40',
    '20,0 34,0 34,22 20,22',
    '66,0 80,0 80,20 66,20',
  ],
} as const satisfies Record<string, readonly string[]>;

/** The icon in a row's tile, named after its row. */
export type RowIcon = keyof typeof rowIcons;

/** The sunken tile at a row's start, with its shape in ink; VoiceOver skips it. */
function IconTile({ icon }: { icon: RowIcon }) {
  const { colors } = useTokens();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.iconTile, { backgroundColor: colors.surfaceSunken }]}
    >
      <Svg width={settingsRowDrawing.icon} height={settingsRowDrawing.icon} viewBox="0 0 100 100">
        {rowIcons[icon].map((points) => (
          <Polygon key={points} points={points} fill={colors.ink} />
        ))}
      </Svg>
    </View>
  );
}

interface RowProps {
  readonly label: string;
  readonly testID?: string;
  /** The shape in the tile at the row's start; without it, the row has no tile. */
  readonly icon?: RowIcon;
}

/** A value longer than this many characters stands under the row's label, not beside it. */
const LONG_VALUE_LENGTH = 16;

/** What a row says on its right and where it stands in its group. */
function useRowLook() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return {
    voice,
    colors,
    tokens,
    label: [typeStyle('rowLabel', tokens), { color: colors.ink }],
    value: [typeStyle('rowSub', tokens), { color: colors.muted }],
  };
}

/**
 * A row that opens a screen, with the setting's value on its right and an
 * optional line of muted text under its label, which VoiceOver reads as the
 * row's hint.
 */
export function NavigationRow(
  props: RowProps & { subtitle?: string; value?: string | undefined; onPress: () => void },
) {
  return <PressRow {...props} chevron />;
}

/** A row that is pressed: it opens a screen behind its chevron, or runs a plain action without one. */
function PressRow({
  label,
  subtitle,
  value,
  onPress,
  testID,
  icon,
  chevron,
}: RowProps & {
  subtitle?: string | undefined;
  value?: string | undefined;
  onPress: () => void;
  chevron: boolean;
}) {
  const look = useRowLook();
  // At the largest text sizes, or when the value is long (an email), the value drops under the label
  // instead of squeezing it: «Акаунт і синхронізація» broke mid-word beside the email (owner, 07.12).
  const longValue = value !== undefined && value.length > LONG_VALUE_LENGTH;
  const stacked = useTextScale() > STACK_AT_FONT_SCALE || longValue;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value === undefined ? label : `${label}, ${value}`}
      accessibilityHint={subtitle}
      {...look.voice}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: look.colors.surfaceSunken },
      ]}
    >
      {icon !== undefined && <IconTile icon={icon} />}
      {stacked ? (
        <View style={styles.grow}>
          <Text {...roleTextSize('rowLabel')} style={look.label}>
            {label}
          </Text>
          {subtitle !== undefined && (
            <Text {...roleTextSize('rowSub')} style={look.value}>
              {subtitle}
            </Text>
          )}
          {value !== undefined && (
            <Text
              {...roleTextSize('rowSub')}
              {...(longValue && { numberOfLines: 1, ellipsizeMode: 'middle' as const })}
              style={look.value}
            >
              {value}
            </Text>
          )}
        </View>
      ) : (
        <>
          <RowText look={look} label={label} subtitle={subtitle} />
          {value !== undefined && (
            <Text
              {...roleTextSize('rowSub')}
              numberOfLines={1}
              ellipsizeMode="middle"
              style={[look.value, styles.trailing]}
            >
              {value}
            </Text>
          )}
        </>
      )}
      {chevron && (
        <View testID={testID === undefined ? undefined : `${testID}-chevron`}>
          <RowChevron />
        </View>
      )}
    </Pressable>
  );
}

/** What a settings row has at its end: a chevron with the value it opens, a switch, or a plain action. */
export type SettingsRowEnd =
  | { readonly kind: 'chevron'; readonly value?: string | undefined; readonly onPress: () => void }
  | {
      readonly kind: 'switch';
      readonly value: boolean;
      readonly onChange: (value: boolean) => void;
    }
  | { readonly kind: 'action'; readonly onPress: () => void };

/**
 * A row of the Settings list (board 11, screen 83): its icon, its title, the
 * line under it and one end. The line is given on every row; only a row whose
 * line depends on what the device reports passes undefined.
 */
export function SettingsRow({
  end,
  ...row
}: {
  readonly label: string;
  readonly testID?: string;
  readonly icon: RowIcon;
  readonly subtitle: string | undefined;
  readonly end: SettingsRowEnd;
}) {
  switch (end.kind) {
    case 'chevron':
      return <PressRow {...row} value={end.value} onPress={end.onPress} chevron />;
    case 'switch':
      return <SwitchRow {...row} value={end.value} onChange={end.onChange} />;
    case 'action':
      return <PressRow {...row} onPress={end.onPress} chevron={false} />;
  }
}

/**
 * A row with an on/off switch, and an optional line of muted text under its
 * label. VoiceOver reads the row once, at its switch: the label, then the
 * line as the switch's hint.
 */
export function SwitchRow({
  label,
  subtitle,
  value,
  onChange,
  testID,
  icon,
}: RowProps & {
  subtitle?: string | undefined;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const look = useRowLook();
  // At the largest text sizes the switch drops under the label instead of squeezing it.
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  return (
    <View style={[styles.row, stacked && styles.stackedRow]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.lead, !stacked && styles.grow]}
      >
        {icon !== undefined && <IconTile icon={icon} />}
        <RowText look={look} label={label} subtitle={subtitle} />
      </View>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={subtitle}
        {...look.voice}
        value={value}
        onValueChange={onChange}
      />
    </View>
  );
}

/** A row's label and the optional muted line under it. */
function RowText({
  look,
  label,
  subtitle,
}: {
  look: ReturnType<typeof useRowLook>;
  label: string;
  subtitle: string | undefined;
}) {
  return (
    <View style={styles.text}>
      <Text {...roleTextSize('rowLabel')} style={look.label}>
        {label}
      </Text>
      {subtitle !== undefined && (
        <Text {...roleTextSize('rowSub')} style={look.value}>
          {subtitle}
        </Text>
      )}
    </View>
  );
}

/**
 * A row that picks one of a few values: its label, an optional line and,
 * under them, the segmented control, whose segments VoiceOver reads with the label.
 */
export function ChoiceRow<T extends string>({
  label,
  subtitle,
  icon,
  testID,
  segments,
  selected,
  onSelect,
  children,
}: RowProps & {
  subtitle?: string;
  segments: readonly Segment<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** What the row shows between its label and its control, e.g. a preview. */
  children?: ReactNode;
}) {
  const look = useRowLook();
  return (
    <View testID={testID} style={[styles.row, styles.choiceRow]}>
      <View style={styles.lead}>
        {icon !== undefined && <IconTile icon={icon} />}
        <RowText look={look} label={label} subtitle={subtitle} />
      </View>
      {children}
      <SegmentedControl
        accessibilityLabel={label}
        segments={segments}
        selected={selected}
        onSelect={onSelect}
      />
    </View>
  );
}

/**
 * A time of day in a group of rows, drawn in the word family, with a chevron.
 * Its actions slide out on a swipe to the left and are VoiceOver actions too.
 * Needs a `GestureHandlerRootView` above it.
 */
export function TimeRow({
  time,
  accessibilityLabel,
  accessibilityHint,
  actions,
  onPress,
  testID,
}: {
  /** The time as the row shows it, e.g. «09:00». */
  time: string;
  /** The row as VoiceOver reads it, e.g. «Сповіщення о 09:00». */
  accessibilityLabel: string;
  /** What VoiceOver adds for a row that a tap acts on, e.g. «Змінити час». */
  accessibilityHint?: string;
  actions: readonly RowAction[];
  /** What a tap does; without it, a tap does nothing. */
  onPress?: () => void;
  testID: string;
}) {
  const look = useRowLook();
  return (
    <SwipeableRow testID={testID} actions={actions}>
      <Pressable
        testID={`${testID}-content`}
        accessible
        accessibilityRole={onPress === undefined ? undefined : 'button'}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={onPress === undefined ? undefined : accessibilityHint}
        {...rowActionProps(actions)}
        {...look.voice}
        onPress={onPress}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor:
              pressed && onPress !== undefined ? look.colors.surfaceSunken : look.colors.surface,
          },
        ]}
      >
        <DigitText
          {...roleTextSize('reminderTime')}
          style={[typeStyle('reminderTime', look.tokens), styles.grow, { color: look.colors.ink }]}
        >
          {time}
        </DigitText>
        <RowChevron />
      </Pressable>
    </SwipeableRow>
  );
}

/** A slider's track and thumb, drawn only, for the row that waits for its version. */
/** The cross on a destructive card's tile (design `SlovoApp`, the reset button), on a 20 × 20 box. */
const CROSS = '0,3 3,0 10,7 17,0 20,3 13,10 20,17 17,20 10,13 3,20 0,17 7,10';

/**
 * A card of its own for a single destructive action, under the groups: a
 * cross on a destructive tile and the label, centred.
 */
export function SettingsActionCard({
  label,
  testID,
  onPress,
}: {
  label: string;
  testID?: string;
  onPress: () => void;
}) {
  const look = useRowLook();
  const { colors, radii } = look.tokens;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...look.voice}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        styles.actionCard,
        {
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
          borderColor: colors.line,
          borderRadius: radii.card,
        },
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.iconTile, { backgroundColor: colors.destructive }]}
      >
        <Svg width={settingsRowDrawing.icon} height={settingsRowDrawing.icon} viewBox="0 0 20 20">
          <Polygon points={CROSS} fill={onFill} />
        </Svg>
      </View>
      <Text {...roleTextSize('rowLabel')} style={look.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  divider: { height: StyleSheet.hairlineWidth },
  titled: { gap: space[2] },
  title: { paddingHorizontal: space[1] },
  group: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    minHeight: minTouchTarget + space[2],
    flexDirection: 'row',
    alignItems: 'center',
    gap: settingsRowDrawing.gap,
    paddingHorizontal: settingsRowDrawing.paddingHorizontal,
    paddingVertical: settingsRowDrawing.paddingVertical,
  },
  stackedRow: { flexDirection: 'column', alignItems: 'flex-start' },
  choiceRow: { flexDirection: 'column', alignItems: 'stretch' },
  lead: { flexDirection: 'row', alignItems: 'center', gap: settingsRowDrawing.gap },
  text: { flex: 1, minWidth: 0, gap: space[1] },
  iconTile: {
    width: settingsRowDrawing.iconTile,
    height: settingsRowDrawing.iconTile,
    borderRadius: settingsRowDrawing.iconTileRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCard: { justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1 },
  trailing: { flexShrink: 1, maxWidth: settingsRowDrawing.trailingMaxWidth, textAlign: 'right' },
});
