import { fill } from '@slovo/contracts';
import {
  WEEKDAYS,
  WORD_NOTIFICATIONS_A_DAY_AT_MOST,
  WORD_SOURCES,
  type NotificationSlot,
  type NotificationsState,
} from '@slovo/core';
import {
  Chip,
  DayToggles,
  NavigationRow,
  SettingsGroup,
  space,
  Stepper,
  SwitchRow,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { deviceClock } from '../device/device-clock';
import { editionStrings } from '../edition/edition';
import { useXpLogState } from '../progress/xp-log';
import {
  useNotificationsChanges,
  useNotificationsShownOn,
  useNotificationsState,
} from './notifications';
import { dateOfTime, timeOfDay } from './notification-scheduler';
import { TimePickerSheet, timePickerAvailable } from './time-picker';

const strings = editionStrings.notifications;

/** A line under a card that says why a change was not kept, with the state it was refused in. */
interface Refused {
  readonly hint: string;
  readonly at: 'when' | 'days' | 'sources' | 'streak';
  readonly state: NotificationsState;
}

/**
 * The notifications of Settings › Сповіщення on one screen (ADR 0243): the
 * switch «Сповіщення» on top, on while the reader's choice is on and iOS
 * allows notifications, and, while it is on, the cards «Скільки разів на
 * день» (a stepper), «Коли» (the first and the last time, or one time with
 * one a day, and the line naming every time of a day), «У які дні» (seven day
 * toggles), «Які слова» (a chip per Word source) and «Серія» (the evening
 * Reminder's switch, whose line says when it comes by whether a Daily Goal is
 * set, and its time). The Core makes the plan; the screen only
 * draws the schedule. A change applies at once. Tapping a time opens the
 * system time picker, which a dev client built before the native batch
 * lacks: then the rows do nothing. A change the Core refuses is not kept and
 * a line under its card says why, until something changes.
 */
export function NotificationTimes() {
  const state = useNotificationsState();
  const { times, schedule } = state;
  const shownOn = useNotificationsShownOn();
  const { dailyGoal } = useXpLogState();
  const { keepTime, setOn, setCount, toggleDay, toggleSource, setReminder } =
    useNotificationsChanges();
  const tokens = useTokens();
  const { voice } = useEdition();
  /** The row being picked for, and where the picker starts. */
  const [picking, setPicking] = useState<{ slot: NotificationSlot; value: Date }>();
  const [refused, setRefused] = useState<Refused>();
  const hintStyle = [typeStyle('hint', tokens), styles.hint, { color: tokens.colors.ink }];

  /** Shows the line of a refusal made in `before`; it shows while the state stays as it was. */
  function refuse(hint: string, at: Refused['at'], before: NotificationsState) {
    setRefused({ hint, at, state: before });
    AccessibilityInfo.announceForAccessibility(hint);
  }

  function pick(slot: NotificationSlot, time: string) {
    if (!timePickerAvailable()) return;
    setRefused(undefined);
    setPicking({ slot, value: dateOfTime(time, deviceClock.now()) });
  }

  function keep(picked: Date) {
    if (picking === undefined) return;
    const before = state;
    setPicking(undefined);
    const { slot } = picking;
    void keepTime(slot, timeOfDay(picked)).then((refusal) => {
      if (refusal === 'order')
        refuse(strings.orderHint, slot === 'reminder' ? 'streak' : 'when', before);
    });
  }

  const hintAt = (at: Refused['at']) =>
    refused?.at === at && refused.state === state ? (
      <Text testID={`notifications-${at}-hint`} {...voice} style={hintStyle}>
        {refused.hint}
      </Text>
    ) : null;

  const [last = schedule.first, ...earlierFirst] = [...schedule.times].reverse();
  const earlierTimes = earlierFirst.reverse();

  return (
    <>
      <SettingsGroup>
        <SwitchRow
          testID="notifications-on"
          label={strings.title}
          value={shownOn}
          onChange={setOn}
        />
      </SettingsGroup>
      {shownOn && times.kind === 'on' && (
        <View style={styles.cards}>
          <SettingsGroup title={strings.count.title}>
            <View style={styles.inset}>
              <Stepper
                testID="notifications-count"
                accessibilityLabel={strings.count.title}
                fewerLabel={strings.count.fewer}
                moreLabel={strings.count.more}
                value={schedule.count}
                min={1}
                max={WORD_NOTIFICATIONS_A_DAY_AT_MOST}
                onChange={(count) => {
                  const before = state;
                  void setCount(count).then((refusal) => {
                    if (refusal === 'order') refuse(strings.orderHint, 'when', before);
                  });
                }}
              />
            </View>
          </SettingsGroup>
          <View>
            <SettingsGroup title={strings.when.title}>
              <NavigationRow
                testID="notifications-word"
                label={schedule.count > 1 ? strings.when.first : strings.when.time}
                value={schedule.first}
                onPress={() => {
                  pick('word', schedule.first);
                }}
              />
              {schedule.count > 1 && (
                <NavigationRow
                  testID="notifications-last"
                  label={strings.when.last}
                  value={schedule.last}
                  onPress={() => {
                    pick('last', schedule.last);
                  }}
                />
              )}
            </SettingsGroup>
            {earlierTimes.length > 0 && (
              <Text testID="notifications-times" {...voice} style={hintStyle}>
                {fill(strings.when.times, { times: earlierTimes.join(', '), last })}
              </Text>
            )}
            {hintAt('when')}
          </View>
          <View>
            <SettingsGroup title={strings.days.title}>
              <DayToggles
                testID="notifications-days"
                labels={strings.days.short}
                names={strings.days.names}
                on={WEEKDAYS.map((day) => schedule.days.includes(day))}
                onPress={(index) => {
                  const day = WEEKDAYS[index];
                  if (day === undefined) return;
                  const before = state;
                  void toggleDay(day).then((refusal) => {
                    if (refusal === 'last') refuse(strings.days.keepOne, 'days', before);
                  });
                }}
              />
            </SettingsGroup>
            {hintAt('days')}
          </View>
          <View>
            <SettingsGroup title={strings.sources.title}>
              <View style={[styles.inset, styles.chips]}>
                {WORD_SOURCES.map((source) => (
                  <Chip
                    key={source}
                    testID={`notifications-source-${source}`}
                    label={strings.sources[source]}
                    on={schedule.sources.includes(source)}
                    onPress={() => {
                      const before = state;
                      void toggleSource(source).then((refusal) => {
                        if (refusal === 'last') refuse(strings.sources.keepOne, 'sources', before);
                      });
                    }}
                  />
                ))}
              </View>
            </SettingsGroup>
            <Text {...voice} style={hintStyle}>
              {strings.sources.morning}
            </Text>
            {hintAt('sources')}
          </View>
          <View>
            <SettingsGroup title={strings.streak.title}>
              <SwitchRow
                testID="notifications-reminder-on"
                label={strings.streak.reminder}
                subtitle={
                  dailyGoal === null ? strings.streak.lineWithoutDailyGoal : strings.streak.line
                }
                value={schedule.reminder.on}
                onChange={(on) => {
                  const before = state;
                  void setReminder(on).then((refusal) => {
                    if (refusal === 'order') refuse(strings.orderHint, 'streak', before);
                  });
                }}
              />
              {schedule.reminder.on && (
                <NavigationRow
                  testID="notifications-reminder"
                  label={strings.streak.time}
                  value={schedule.reminder.time}
                  onPress={() => {
                    pick('reminder', schedule.reminder.time);
                  }}
                />
              )}
            </SettingsGroup>
            {hintAt('streak')}
          </View>
        </View>
      )}
      <TimePickerSheet
        visible={picking !== undefined}
        value={picking?.value ?? deviceClock.now()}
        onPick={keep}
        onClose={() => {
          setPicking(undefined);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  cards: { marginTop: space[6], gap: space[6] },
  inset: { padding: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  hint: { marginTop: space[2], paddingHorizontal: space[1] },
});
