import {
  fill,
  pluralCount,
  RARITIES,
  type MixKindWeight,
  type QuickQuestionEvery,
} from '@slovo/contracts';
import { categoriesTakenOut, type MixKind, type MixKindName } from '@slovo/core';
import {
  BottomSheet,
  Button,
  Chip,
  fontScaleCap,
  MixCategoryCover,
  minTouchTarget,
  MixSettingTile,
  PressedTile,
  RarityRangePicker,
  SegmentedControl,
  SheetScrollView,
  SheetTitle,
  space,
  STACK_AT_FONT_SCALE,
  typeStyle,
  useEdition,
  useTokens,
  type MixCoverTone,
  type MixSettingBar,
  useTextScale,
} from '@slovo/ui';
import { mixScreenDrawing as drawing, sheetLayout } from '@slovo/ui/tokens';
import { useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { edition, editionStrings } from '../edition/edition';
import { useComposition } from '../composition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useInForeground } from '../foreground/in-foreground';
import { useOpenScreen } from '../use-open-screen';
import { useMixChanges, useMixScreenModel, useMixState } from './mix';
import type { MixChipModel, MixScreenModel } from './mix-screen';
import { useRarityRange } from './rarity-range';

const strings = editionStrings.mix;

/** The sheet a setting tile opens, or the Categories of Corrections the kinds' sheet leads to. */
type MixSheet = 'rarity' | 'kinds' | 'correctionCategories' | 'quickQuestion';

/**
 * «Мої Теми» (board XMix, variant E) under its title: the setting tiles
 * «Рідкість», «Типи» and «Питання», each while the Edition turns its part
 * on and each opening its sheet, then the Categories of Words as covers in
 * the Edition's groups. A change applies at once (the Core's Mix). «Приховане» is not at its
 * foot (owner 02.12); Settings keeps its own row to the Hidden screen.
 */
export function MixChoices({ categories }: { categories: CategoriesAtOnce }) {
  // The sheet stays drawn while it slides away, so it leaves whole, and goes once it is gone.
  const [sheet, setSheet] = useState<{ open: boolean; showing: MixSheet }>();
  const model = useMixScreenModel();
  const open = (showing: MixSheet) => {
    setSheet({ open: true, showing });
  };
  const close = () => {
    setSheet((was) => was && { ...was, open: false });
  };
  return (
    <>
      <SettingTiles model={model} open={open} />
      <CategoryGroups model={model} categories={categories} />
      <BottomSheet
        visible={sheet?.open === true}
        onClose={close}
        onDismissed={() => {
          setSheet((was) => (was?.open === true ? was : undefined));
        }}
        testID="mix-sheet"
      >
        {sheet !== undefined && (
          // A long sheet scrolls inside itself, under its plate and over «Готово»;
          // a pull down on it at its top closes the sheet.
          <SheetScrollView contentContainerStyle={styles.sheetContent} testID="mix-sheet-scroll">
            <SheetContent sheet={sheet.showing} model={model} open={open} />
          </SheetScrollView>
        )}
        <Button label={strings.sheets.done} onPress={close} testID="mix-sheet-done" />
      </BottomSheet>
    </>
  );
}

/**
 * The value last chosen on screen, shown at once until its change and every
 * change chosen before it are done: the Mix tells of a change only once it is
 * written and the Feed's eligibility read again. Then the Mix's own value
 * shows, so a change that could not be kept goes back.
 */
function useChosenAtOnce<T>(actual: T): [T, (chosen: T, change: Promise<unknown>) => void] {
  const [chosen, setChosen] = useState<{ value: T }>();
  const latest = useRef<object | undefined>(undefined);
  return [
    chosen === undefined ? actual : chosen.value,
    (value, change) => {
      const turn = {};
      latest.current = turn;
      setChosen({ value });
      void change.finally(() => {
        if (latest.current === turn) setChosen(undefined);
      });
    },
  ];
}

/** The Categories of Words chosen on screen, by id, and how to choose more. */
export interface CategoriesAtOnce {
  readonly chosen: ReadonlyMap<string, boolean>;
  /** Shows the Categories in the Mix (`inMix`) or out of it at once, and keeps the choice once the taps settle. */
  readonly choose: (categoryIds: readonly string[], inMix: boolean) => void;
}

/**
 * How long the covers wait after the last tap before the Mix keeps the
 * choices. Each change of the Mix writes the user state and has the Cycle,
 * the Feed, the plan and the Game read eligibility again, which held the JS
 * thread at every tap: a cover turned on and quickly off froze the screen
 * (owner, iPhone, build 1.0 (9)). Taps inside the wait cost one change, and
 * a choice taken back costs none.
 */
export const CATEGORY_TAPS_SETTLE_MS = 600;

/**
 * The Categories of Words chosen on screen, shown at once and kept by the
 * Mix in one change once the taps settle, when the screen loses focus or
 * when the app leaves the foreground; each shows as chosen until its change
 * and every change chosen after it for the same Category are done. The screen
 * holds it, so its covers and the count beside its title change in the same
 * frame. While the screen is in focus in the foreground it holds eligibility
 * (the Core's `holdEligibility`): a settled change only writes the Mix, and
 * the Cycle, the plan, the Feed and the Game, none of them on screen, follow
 * every change once the reader leaves, after the choices still waiting are kept.
 */
export function useCategoriesAtOnce(): CategoriesAtOnce {
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const { setCategories } = useMixChanges();
  /** The choices since the Mix was last asked to keep them, the last per Category. */
  const waiting = useRef(new Map<string, boolean>());
  const turns = useRef(new Map<string, object>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Asks the Mix to keep the waiting choices; resolves once it has. */
  const keep = useCallback((): Promise<unknown> => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (waiting.current.size === 0) return Promise.resolve();
    const choices = [...waiting.current];
    waiting.current = new Map();
    const turn = {};
    for (const [id] of choices) turns.current.set(id, turn);
    // A choice the Mix already has, as a cover turned on and quickly off, the Mix keeps
    // without writing or reading eligibility again.
    const ids = (inMix: boolean) => choices.filter(([, isIn]) => isIn === inMix).map(([id]) => id);
    const [putIn, takeOut] = [ids(true), ids(false)];
    // In before out, so taking out never meets a last Category the same taps put back.
    return Promise.all([
      putIn.length > 0 && setCategories(putIn, true),
      takeOut.length > 0 && setCategories(takeOut, false),
    ]).finally(() => {
      const done = choices
        .map(([id]) => id)
        .filter((id) => turns.current.get(id) === turn && !waiting.current.has(id));
      for (const id of done) turns.current.delete(id);
      setChosen((was) => new Map([...was].filter(([id]) => !done.includes(id))));
    });
  }, [setCategories]);
  // Read through a ref, so a timer set at an older render keeps the choices in the Mix open now.
  const keepRef = useRef(keep);
  useEffect(() => {
    keepRef.current = keep;
  }, [keep]);
  const choose = useCallback((categoryIds: readonly string[], inMix: boolean) => {
    for (const id of categoryIds) waiting.current.set(id, inMix);
    setChosen((was) => new Map([...was, ...categoryIds.map((id) => [id, inMix] as const)]));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void keepRef.current();
    }, CATEGORY_TAPS_SETTLE_MS);
  }, []);
  const composition = useComposition();
  const inForeground = useInForeground();
  useFocusEffect(
    useCallback(() => {
      if (!inForeground) return undefined;
      const release = composition.holdEligibility();
      return () => {
        void keepRef.current().finally(release);
      };
    }, [composition, inForeground]),
  );
  return { chosen, choose };
}

/** How many Categories of Words are in the Mix as chosen on screen, «12 з 16», for beside the title. */
export function useMixCount(chosen: CategoriesAtOnce['chosen']): {
  readonly text: string;
  readonly label: string;
} {
  const { chips } = useMixScreenModel();
  const selected = String(chips.filter(({ id, on }) => chosen.get(id) ?? on).length);
  return {
    text: fill(strings.count, { selected, total: String(chips.length) }),
    label: fill(pluralCount(edition.locale)(strings.countLabel, chips.length), { selected }),
  };
}

/** The Quick Question frequencies on offer, from never to every 6th card, by their names. */
const QUICK_QUESTION_EVERY: readonly {
  every: QuickQuestionEvery;
  name: 'off' | 'rare' | 'normal' | 'often';
}[] = [
  { every: 'off', name: 'off' },
  { every: 20, name: 'rare' },
  { every: 10, name: 'normal' },
  { every: 6, name: 'often' },
];

const WEIGHTS: readonly MixKindWeight[] = ['less', 'normal', 'more'];

/** A kind's level on its tile's bar: out, then each weight in turn; in at «Помірно» while there are no weights. */
function levelOf(on: boolean, weight: MixKindWeight | undefined): number {
  if (!on) return 0;
  return weight === undefined ? 2 : WEIGHTS.indexOf(weight) + 1;
}

function SettingTiles({ model, open }: { model: MixScreenModel; open: (sheet: MixSheet) => void }) {
  const inEffect = useEditionInEffect();
  const { range } = useRarityRange();
  const { quickQuestionEvery } = useMixState();
  const { bar } = drawing;
  const tiles: {
    sheet: MixSheet;
    label: string;
    value: string;
    accessibilityLabel?: string | undefined;
    bars: readonly MixSettingBar[];
  }[] = [];
  if (inEffect.isFeatureEnabled('rarityCeiling'))
    tiles.push({
      sheet: 'rarity',
      label: strings.tiles.rarity,
      value:
        range.from === RARITIES[0] && range.to === RARITIES[RARITIES.length - 1]
          ? strings.tiles.rarityAll
          : range.from === range.to
            ? String(range.from)
            : `${String(range.from)}–${String(range.to)}`,
      bars: RARITIES.map((rarity, at) => ({
        height: bar.base + at * bar.rarityStep,
        lit: rarity >= range.from && rarity <= range.to ? 'accent' : false,
      })),
    });
  if (model.kinds.length > 0) {
    const kindsIn = String(model.kinds.filter(({ on }) => on).length);
    const kindsAll = String(model.kinds.length);
    tiles.push({
      sheet: 'kinds',
      label: strings.tiles.kinds,
      value: `${kindsIn}/${kindsAll}`,
      accessibilityLabel: fill(strings.tiles.kindsLabel, { selected: kindsIn, total: kindsAll }),
      bars: model.kinds.map(({ entryKind, on }) => {
        const level = levelOf(on, model.kindWeights?.[entryKind]);
        return { height: bar.base + level * bar.levelStep, lit: level > 0 ? 'ink' : false };
      }),
    });
  }
  if (inEffect.isFeatureEnabled('quickQuestion')) {
    const at = QUICK_QUESTION_EVERY.findIndex(({ every }) => every === quickQuestionEvery);
    const chosen = QUICK_QUESTION_EVERY[at];
    if (chosen !== undefined)
      tiles.push({
        sheet: 'quickQuestion',
        label: strings.tiles.quickQuestion,
        value: strings.quickQuestion[chosen.name],
        bars: [1, 2, 3].map((step) => ({
          height: bar.base + step * bar.levelStep,
          lit: step <= at ? 'accent' : false,
        })),
      });
  }
  if (tiles.length === 0) return null;
  return (
    <View style={styles.tiles}>
      {tiles.map((tile) => (
        <View key={tile.sheet} style={styles.cell}>
          <MixSettingTile
            testID={`mix-tile-${tile.sheet}`}
            label={tile.label}
            value={tile.value}
            accessibilityLabel={tile.accessibilityLabel}
            bars={tile.bars}
            onPress={() => {
              open(tile.sheet);
            }}
          />
        </View>
      ))}
    </View>
  );
}

function SheetContent({
  sheet,
  model,
  open,
}: {
  sheet: MixSheet;
  model: MixScreenModel;
  open: (sheet: MixSheet) => void;
}) {
  switch (sheet) {
    case 'rarity':
      return <RaritySheet />;
    case 'kinds':
      return <KindsSheet model={model} open={open} />;
    case 'correctionCategories':
      return <CorrectionCategoriesSheet model={model} open={open} />;
    case 'quickQuestion':
      return <QuickQuestionSheet />;
  }
}

/**
 * The Rarity Range and, while the Edition has it, the Rarity Test that sets
 * it again; the sheet closes as the test comes on screen.
 */
function RaritySheet() {
  const { range, setRange } = useRarityRange();
  const rarityTest = useEditionInEffect().isFeatureEnabled('rarityTest');
  const openScreen = useOpenScreen();
  return (
    <>
      <SheetTitle>{strings.sheets.rarity}</SheetTitle>
      <RarityRangePicker
        testID="mix-rarity"
        rarities={RARITIES}
        range={range}
        onChange={setRange}
      />
      {rarityTest && (
        <Button
          variant="neutral"
          testID="mix-rarity-test"
          label={editionStrings.rarityTest.retake}
          onPress={() => {
            openScreen('/settings/rarity-test?from=mix');
          }}
        />
      )}
    </>
  );
}

function KindsSheet({ model, open }: { model: MixScreenModel; open: (sheet: MixSheet) => void }) {
  return (
    <>
      <SheetTitle>{strings.sheets.kinds}</SheetTitle>
      <View style={styles.sheetBody}>
        {model.kinds.map(({ entryKind, name, on }, at) => (
          <KindRow
            key={entryKind}
            kind={entryKind}
            name={name}
            on={on}
            weight={model.kindWeights?.[entryKind]}
            first={at === 0}
            corrections={entryKind === 'correction' ? model.correctionCategories : undefined}
            open={open}
          />
        ))}
      </View>
    </>
  );
}

/**
 * A kind's row of the kinds' sheet: its name and line, and its choice, «Вимк»
 * and its Mix kind weights, «Менше», «Помірно», «Більше», while the Edition
 * turns the weights on, else «Вимк» and «Увімк»; under Corrections while
 * they are in, the row that opens their Categories. The choice shows at once.
 */
function KindRow({
  kind,
  name,
  on,
  weight,
  first,
  corrections,
  open,
}: {
  kind: MixKind;
  name: MixKindName;
  on: boolean;
  weight: MixKindWeight | undefined;
  first: boolean;
  corrections: MixScreenModel['correctionCategories'];
  open: (sheet: MixSheet) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { setKind } = useMixChanges();
  const [selected, choose] = useChosenAtOnce<'off' | 'on' | MixKindWeight>(
    !on ? 'off' : (weight ?? 'on'),
  );
  const shownOn = selected !== 'off';
  const segment = (value: 'off' | 'on' | MixKindWeight) => ({
    value,
    label: strings.kindWeight[value],
    testID: `mix-${name}-${value}`,
  });
  const segments =
    weight === undefined
      ? [segment('off'), segment('on')]
      : [segment('off'), ...WEIGHTS.map(segment)];
  return (
    <View
      style={[
        styles.kind,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
      ]}
    >
      <View style={[styles.kindText, !shownOn && { opacity: 0.5 }]}>
        <Text {...voice} style={[typeStyle('hintRowTitle', tokens), { color: colors.ink }]}>
          {strings[name].title}
        </Text>
        <Text {...voice} style={[typeStyle('rowSub', tokens), { color: colors.muted }]}>
          {strings[name].subtitle}
        </Text>
      </View>
      <SegmentedControl
        accessibilityLabel={fill(strings.kindWeight.title, { kind: strings[name].title })}
        segments={segments}
        selected={selected}
        onSelect={(chosen) => {
          // Each choice is the kind's whole state, in the Mix and at the weight chosen, so the
          // Mix ends on the last tap: a quick tap can run this handler of an earlier render,
          // whose `selected` no longer shows what was chosen (owner check 1.12).
          choose(
            chosen,
            chosen === 'off' || chosen === 'on'
              ? setKind(kind, chosen === 'on')
              : setKind(kind, true, chosen),
          );
        }}
      />
      {shownOn && corrections !== undefined && (
        <Pressable
          testID="mix-correction-categories"
          accessibilityRole="button"
          onPress={() => {
            open('correctionCategories');
          }}
          style={[styles.subRow, { borderColor: colors.line }]}
        >
          <Text
            {...voice}
            style={[typeStyle('rowLabel', tokens), styles.grow, { color: colors.ink }]}
          >
            {strings.correctionCategories.row}
          </Text>
          <Text {...voice} style={[typeStyle('headerAction', tokens), { color: colors.ink }]}>
            {fill(strings.correctionCategories.count, countOf(corrections.chips))}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function CorrectionCategoriesSheet({
  model,
  open,
}: {
  model: MixScreenModel;
  open: (sheet: MixSheet) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { toggleCategory } = useMixChanges();
  const list = model.correctionCategories;
  return (
    <>
      <SheetTitle>{strings.sheets.correctionCategories}</SheetTitle>
      {list !== undefined && (
        <View style={styles.sheetBody}>
          <View style={styles.between}>
            <Text {...voice} style={[typeStyle('sectionLabel', tokens), { color: colors.ink }]}>
              {fill(strings.correctionCategories.heading, countOf(list.chips))}
            </Text>
            <Chip
              testID="mix-correction-categories-back"
              label={strings.correctionCategories.back}
              on={false}
              onPress={() => {
                open('kinds');
              }}
            />
          </View>
          <Text {...voice} style={[typeStyle('rowSub', tokens), { color: colors.muted }]}>
            {strings.correctionCategories.line}
          </Text>
          <View style={styles.chips}>
            {list.chips.map((chip) => (
              <Chip
                key={chip.id}
                testID={`mix-correction-chip-${chip.id}`}
                label={chip.name}
                accessibilityLabel={fill(strings.corrections.category, { category: chip.name })}
                on={chip.on}
                disabled={chip.disabled}
                accessibilityHint={strings.corrections.lastCategoryHint}
                onPress={() => {
                  void toggleCategory(chip.id, !chip.on, 'correction');
                }}
              />
            ))}
          </View>
          {list.lastCategoryHint && (
            <Text
              testID="mix-correction-last-category-hint"
              // VoiceOver reads it as the hint of the disabled chip instead.
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              {...voice}
              style={[typeStyle('sub', tokens), { color: colors.muted }]}
            >
              {strings.corrections.lastCategoryHint}
            </Text>
          )}
        </View>
      )}
    </>
  );
}

function QuickQuestionSheet() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { quickQuestionEvery } = useMixState();
  const { setQuickQuestionEvery } = useMixChanges();
  return (
    <>
      <SheetTitle>{strings.sheets.quickQuestion}</SheetTitle>
      <View style={styles.sheetBody}>
        <Text {...voice} style={[typeStyle('rowSub', tokens), { color: colors.muted }]}>
          {strings.quickQuestion.subtitle}
        </Text>
        <View style={styles.options}>
          {QUICK_QUESTION_EVERY.map(({ every, name }) => {
            const chosen = every === quickQuestionEvery;
            const ink = chosen ? colors.onAccent : colors.ink;
            return (
              <View key={name} style={styles.option}>
                <PressedTile
                  testID={`mix-quick-question-${name}`}
                  tone={chosen ? 'accent' : 'tile'}
                  radius={drawing.sheetOption.radius}
                  accessibilityLabel={`${strings.quickQuestion[name]}, ${strings.quickQuestion.lines[name]}`}
                  accessibilityState={{ selected: chosen }}
                  onPress={() => {
                    void setQuickQuestionEvery(every);
                  }}
                  faceStyle={styles.optionFace}
                >
                  <Text {...voice} style={[typeStyle('reviewTitle', tokens), { color: ink }]}>
                    {strings.quickQuestion[name]}
                  </Text>
                  <Text {...voice} style={[typeStyle('recapLabel', tokens), { color: ink }]}>
                    {strings.quickQuestion.lines[name]}
                  </Text>
                </PressedTile>
              </View>
            );
          })}
        </View>
      </View>
    </>
  );
}

/** How many of the chips are on, of how many, for a count template. */
function countOf(chips: readonly MixChipModel[]): { selected: string; total: string } {
  return {
    selected: String(chips.filter(({ on }) => on).length),
    total: String(chips.length),
  };
}

/**
 * The Categories of Words as covers in the Edition's groups, each under its
 * name and the button that puts all of its Categories in, «усі», or, while
 * they all are, takes them out, «зняти»; a group of `twoColumnsUpTo`
 * Categories or fewer in two columns of big covers, a bigger one in three.
 * Without groups the Categories are one list. A cover draws the board's
 * pictogram for its Category's place among the Edition's Categories.
 */
function CategoryGroups({
  model,
  categories: { chosen, choose },
}: {
  model: MixScreenModel;
  categories: CategoriesAtOnce;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const onToggle = useCallback(
    (categoryId: string, inMix: boolean) => {
      choose([categoryId], inMix);
    },
    [choose],
  );
  const openScreen = useOpenScreen();
  const onOpen = useCallback(
    (categoryId: string) => {
      openScreen(`/category/${categoryId}`);
    },
    [openScreen],
  );
  /** Whether the Category shows in the Mix: as chosen on screen, else as the Mix has it. */
  const shownOn = ({ id, on }: MixChipModel) => chosen.get(id) ?? on;
  // The last Category shown in takes no tap, as the Mix keeps the last one in (`categoryPlace`).
  const lastShown = model.chips.filter(shownOn).length === 1;
  const places = new Map(model.chips.map((chip, place) => [chip.id, { chip, place }]));
  const named = (edition.categoryGroups ?? []).map(({ name, categories }) => ({
    name,
    members: categories.flatMap((id) => places.get(id) ?? []),
  }));
  // A Category of the pack no group names, such as one a content update adds, still shows, last.
  const grouped = new Set(named.flatMap(({ members }) => members.map(({ chip }) => chip.id)));
  const rest = {
    name: undefined,
    members: [...places.values()].filter(({ chip }) => !grouped.has(chip.id)),
  };
  const groups = [...named, rest].filter(({ members }) => members.length > 0);
  // At a large text size a group's toggle stands under its name, and both stop growing at
  // 1.3×: on one 343 pt line «2 з 2 · зняти» at 3.1× took the whole width (#2257).
  const stacked = useTextScale() >= STACK_AT_FONT_SCALE;
  return (
    <View style={styles.groups}>
      {groups.map(({ name, members }, group) => {
        const all = members.every(({ chip }) => shownOn(chip));
        const ids = members.map(({ chip }) => chip.id);
        const size = members.length <= drawing.twoColumnsUpTo ? 'two' : 'three';
        const columns = size === 'two' ? 2 : 3;
        return (
          <View key={name ?? group} style={styles.group}>
            {name !== undefined && (
              <View style={stacked ? styles.stackedHead : styles.between}>
                <Text
                  {...voice}
                  accessibilityRole="header"
                  maxFontSizeMultiplier={fontScaleCap.number}
                  style={[
                    typeStyle('mixGroupName', tokens),
                    !stacked && styles.grow,
                    { color: colors.ink },
                  ]}
                >
                  {name}
                </Text>
                <Pressable
                  testID={`mix-group-${String(group)}`}
                  accessibilityRole="button"
                  style={styles.groupToggle}
                  onPress={() => {
                    // Drawn as the Core will leave it: a group that holds the Mix's last Categories keeps one lit.
                    const inMix = model.chips.filter(shownOn).map(({ id }) => id);
                    choose(all ? categoriesTakenOut(inMix, ids) : ids, !all);
                  }}
                >
                  <Text
                    {...voice}
                    numberOfLines={1}
                    maxFontSizeMultiplier={fontScaleCap.number}
                    style={[typeStyle('headerAction', tokens), { color: colors.muted }]}
                  >
                    {fill(strings.group.toggle, {
                      ...countOf(members.map(({ chip }) => ({ ...chip, on: shownOn(chip) }))),
                      action: all ? strings.group.none : strings.group.all,
                    })}
                  </Text>
                </Pressable>
              </View>
            )}
            <View style={[styles.covers, { gap: drawing.cover[size].gap }]}>
              {rowsOf(members, columns).map((row, at) => (
                <View key={at} style={[styles.coverRow, { gap: drawing.cover[size].gap }]}>
                  {Array.from({ length: columns }, (_, column) => {
                    const member = row[column];
                    if (member === undefined) return <View key={column} style={styles.cell} />;
                    const { chip, place } = member;
                    const inGroup = at * columns + column;
                    return (
                      <View key={chip.id} style={styles.cell}>
                        <CoverCell
                          id={chip.id}
                          name={chip.name}
                          place={place}
                          inGroup={inGroup}
                          // Every cover on the one sunken ground, quiet or not (owner 02.12).
                          tone="tile"
                          size={size}
                          on={shownOn(chip)}
                          disabled={lastShown && shownOn(chip)}
                          onToggle={onToggle}
                          onOpen={onOpen}
                        />
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        );
      })}
      {lastShown && (
        <Text
          testID="mix-last-category-hint"
          // VoiceOver reads it as the hint of the disabled cover instead.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          {...voice}
          style={[typeStyle('sub', tokens), { color: colors.muted }]}
        >
          {strings.lastCategoryHint}
        </Text>
      )}
    </View>
  );
}

/** One Category's cover, drawn again only when its own Category changes. */
const CoverCell = memo(function CoverCell({
  id,
  name,
  place,
  inGroup,
  tone,
  size,
  on,
  disabled,
  onToggle,
  onOpen,
}: {
  id: string;
  name: string;
  place: number;
  inGroup: number;
  tone: MixCoverTone;
  size: 'two' | 'three';
  on: boolean;
  disabled: boolean;
  onToggle: (categoryId: string, inMix: boolean) => void;
  /** Opens the Category's screen, to see its Words before choosing it. */
  onOpen: (categoryId: string) => void;
}) {
  return (
    <MixCategoryCover
      testID={`mix-chip-${id}`}
      name={name}
      place={place}
      inGroup={inGroup}
      tone={tone}
      size={size}
      on={on}
      disabled={disabled}
      accessibilityHint={strings.lastCategoryHint}
      onPress={() => {
        // The last Category shown in stays in: its choice is drawn at once, before the Mix could refuse it.
        if (!disabled) onToggle(id, !on);
      }}
      onLongPress={() => {
        onOpen(id);
      }}
    />
  );
});

/** The items `columns` by `columns`, the rows of a grid. */
function rowsOf<T>(items: readonly T[], columns: number): (readonly T[])[] {
  const rows: (readonly T[])[] = [];
  for (let at = 0; at < items.length; at += columns) rows.push(items.slice(at, at + columns));
  return rows;
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: drawing.tile.gap },
  cell: { flex: 1, minWidth: 0 },
  groups: { gap: drawing.groupGap, marginTop: drawing.groupGap },
  group: { gap: space[3] },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
  },
  grow: { flex: 1 },
  stackedHead: { alignItems: 'flex-start' },
  covers: {},
  coverRow: { flexDirection: 'row' },
  // The sheet's one gap between the plate, the body and the buttons; the body's rows sit closer.
  sheetContent: { gap: sheetLayout.gap },
  sheetBody: { gap: space[3] },
  kind: { gap: space[3], paddingTop: space[3] },
  groupToggle: { minHeight: minTouchTarget, justifyContent: 'center' },
  kindText: { gap: space[1] },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: minTouchTarget,
    paddingHorizontal: space[3],
    borderRadius: drawing.subRow.radius,
    borderWidth: drawing.subRow.border,
    borderStyle: 'dashed',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  option: { width: '48%', flexGrow: 1 },
  optionFace: {
    height: drawing.sheetOption.height,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[1],
  },
});
