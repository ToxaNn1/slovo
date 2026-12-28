import type { CalendarDay } from '@slovo/core';
import { StyleSheet, Text, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { freezeCard, typeStyle, roleTextSize } from '../tokens';
import { Frost } from './Frost';
import { dayLabel } from './day-label';

/** A day's face, its number's colour and its outline. */
interface DayLook {
  face: string;
  number: string;
  border: string;
}

/**
 * One day of the strip, a square: an Active Day in an accent outline, a frozen day cream under
 * the calendar's frost. Today is no different from any other day: outlined once
 * active, a plain tile until then.
 */
function Day({ day }: { day: CalendarDay }) {
  const tokens = useTokens();
  const { colors } = tokens;
  // Cream looks the same in both Themes, so its number is the light Theme's ink.
  const key = useSchemeColors('light');
  const { strings, voice } = useEdition();
  const active: DayLook = { face: colors.fill, number: colors.onFill, border: colors.fillEdge };
  const plain: DayLook = { face: colors.tile, number: colors.muted, border: colors.line };
  const look = {
    active,
    today: day.state === 'today' && day.active ? active : { ...plain, number: colors.ink },
    missed: plain,
    frozen: { face: key.background, number: key.ink, border: 'transparent' },
    break: { face: colors.surfaceSunken, number: colors.muted, border: 'transparent' },
    future: plain,
  }[day.state];
  return (
    <View
      testID={`profile-freeze-card-${day.date}`}
      accessible
      accessibilityLabel={dayLabel(strings, day)}
      {...voice}
      style={[styles.day, { backgroundColor: look.face, borderColor: look.border }]}
    >
      {day.state === 'frozen' && <Frost />}
      <Text
        {...roleTextSize('freezeDay')}
        style={[typeStyle('freezeDay', tokens), { color: look.number }]}
      >
        {day.day}
      </Text>
    </View>
  );
}

/**
 * The Profile's Streak freeze card (p2): an ink card titled
 * «Заморозка серії» with a cream chip of the freezes `held`, what a freeze
 * does and the 7 `days` ending today; under it two tiles, each a big number
 * over its caption declined by it: the Streak in red, and the days the
 * freezes `saved` in it.
 */
export function StreakFreezeCard({
  held,
  streak,
  saved,
  days,
  testID,
}: {
  held: number;
  streak: number;
  saved: number;
  days: readonly CalendarDay[];
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count } = useEdition();
  const words = strings.settings.profile.freezeCard;
  const tile = (name: string, number: number, caption: string, color: string) => (
    <View
      key={name}
      accessible
      accessibilityLabel={`${String(number)} ${caption}`}
      {...voice}
      style={[styles.tile, { backgroundColor: colors.surfaceSunken }]}
    >
      <Text
        {...roleTextSize('freezeNumber')}
        style={[typeStyle('freezeNumber', tokens), { color }]}
      >
        {String(number)}
      </Text>
      <Text
        {...roleTextSize('freezeCaption')}
        style={[typeStyle('freezeCaption', tokens), { color: colors.muted }]}
      >
        {caption}
      </Text>
    </View>
  );
  return (
    <View testID={testID} style={styles.block}>
      <View style={[styles.card, { backgroundColor: colors.panel }]}>
        <View style={styles.head}>
          <Text
            {...roleTextSize('freezeTitle')}
            accessibilityRole="header"
            {...voice}
            style={[typeStyle('freezeTitle', tokens), styles.title, { color: colors.onPanel }]}
          >
            {words.title}
          </Text>
          <View style={[styles.chip, { backgroundColor: colors.panelButton }]}>
            <Text
              {...roleTextSize('freezeChip')}
              {...voice}
              style={[typeStyle('freezeChip', tokens), { color: colors.onPanelButton }]}
            >
              {fill(words.held, { count: String(held) })}
            </Text>
          </View>
        </View>
        <Text
          {...roleTextSize('freezeText')}
          {...voice}
          style={[typeStyle('freezeText', tokens), styles.text, { color: colors.onPanel }]}
        >
          {words.explanation}
        </Text>
        <View style={styles.strip}>
          {days.map((day) => (
            <Day key={day.date} day={day} />
          ))}
        </View>
      </View>
      <View style={styles.tiles}>
        {tile('streak', streak, count(words.streakDays, streak), colors.accentText)}
        {tile('saved', saved, count(words.saved, saved), colors.ink)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: freezeCard.gap },
  card: {
    gap: freezeCard.gap,
    padding: freezeCard.padding,
    borderRadius: freezeCard.radius,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: freezeCard.tiles.gap },
  title: { flex: 1 },
  chip: {
    height: freezeCard.chip.height,
    paddingHorizontal: freezeCard.chip.paddingX,
    borderRadius: freezeCard.chip.radius,
    justifyContent: 'center',
  },
  text: { opacity: freezeCard.textOpacity },
  strip: { flexDirection: 'row', gap: freezeCard.strip.gap },
  day: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: freezeCard.day.radius,
    borderWidth: freezeCard.day.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', gap: freezeCard.tiles.gap },
  tile: {
    flex: 1,
    gap: freezeCard.tiles.inside,
    padding: freezeCard.tiles.padding,
    borderRadius: freezeCard.tiles.radius,
  },
});
