import { RARITIES, fill, pluralCount } from '@slovo/contracts';
import { RarityRangePicker, SettingsGroup, SettingsRow } from '@slovo/ui';

import { editionStrings } from '@/edition/edition';
import { SettingsSection } from '@/settings/settings-list-groups';
import type {
  LearningProgress,
  LearningRows,
  SettingsListBase,
} from '@/settings/settings-list-state';

const strings = editionStrings.settings;
const subtitles = strings.rowSubtitles;

/**
 * «Навчання»: «Ціль і серія», the Rarity Range and «Мої Теми» (while the tab
 * «Теми» is hidden), the Vocabulary Size Test or, while it is off, the Rarity
 * Test's retake, the questionnaire, «Перерва», the
 * counters, «Самоперевірка» and the hidden Entries.
 */
export function LearningGroup({
  current,
  update,
  edition,
  openScreen,
  rows,
  progress,
}: SettingsListBase & { rows: LearningRows; progress: LearningProgress }) {
  const mixTab = edition.isFeatureEnabled('mixTab');
  const { dailyGoal, weeklyGoal, breakUntil } = progress;
  const plural = pluralCount(edition.locale);
  return (
    <SettingsSection testID="settings-group-learning">
      <SettingsGroup title={strings.groups.learning}>
        {edition.isFeatureEnabled('dailyGoal') && edition.isFeatureEnabled('xpLog') && (
          <SettingsRow
            testID="settings-row-daily-goal"
            icon="dailyGoal"
            label={strings.dailyGoal.title}
            subtitle={subtitles.dailyGoal}
            end={{
              kind: 'chevron',
              // The Daily Goal, else the Weekly Goal (ADR 0244), else «Без цілі».
              value:
                dailyGoal !== null
                  ? plural(strings.dailyGoal.goal, dailyGoal.goal)
                  : weeklyGoal !== null
                    ? plural(strings.dailyGoal.weekGoal, weeklyGoal.goal)
                    : strings.dailyGoal.none,
              onPress: () => {
                openScreen('/settings/daily-goal');
              },
            }}
          />
        )}
        {/* «Рідкість» and «Мої Теми» live on the tab «Теми» while it is shown (CONTEXT.md, Mix). */}
        {!mixTab && edition.isFeatureEnabled('rarityCeiling') && (
          <RarityRangePicker
            testID="settings-rarity"
            rarities={RARITIES}
            range={rows.range}
            onChange={rows.setRange}
          />
        )}
        {!mixTab && (
          <SettingsRow
            testID="settings-row-my-mix"
            icon="myMix"
            label={strings.rows.myMix}
            subtitle={subtitles.myMix}
            end={{
              kind: 'chevron',
              value: rows.mixSummary,
              onPress: () => {
                openScreen('/settings/mix');
              },
            }}
          />
        )}
        {/* The Vocabulary Size Test sets the Rarity Range too, so its row takes the retake's place. */}
        {edition.isFeatureEnabled('vocabularySize') ? (
          <SettingsRow
            testID="settings-row-vocabulary-size"
            icon="rarityTest"
            label={editionStrings.vocabularySize.card.title}
            subtitle={editionStrings.vocabularySize.card.line}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/vocabulary-size');
              },
            }}
          />
        ) : edition.isFeatureEnabled('rarityTest') ? (
          <SettingsRow
            testID="settings-row-rarity-test"
            icon="rarityTest"
            label={editionStrings.rarityTest.retake}
            subtitle={editionStrings.rarityTest.subtitle}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/rarity-test');
              },
            }}
          />
        ) : null}
        {rows.questionnaireShown && (
          <SettingsRow
            testID="settings-row-questionnaire"
            icon="questionnaire"
            label={strings.rows.questionnaire}
            subtitle={subtitles.questionnaire}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/questionnaire');
              },
            }}
          />
        )}
        {edition.isFeatureEnabled('streakBreak') && (
          <SettingsRow
            testID="settings-row-streak-break"
            icon="streakBreak"
            label={strings.rows.streakBreak}
            subtitle={
              breakUntil === undefined
                ? subtitles.streakBreak
                : fill(subtitles.streakBreakRunning, { date: breakUntil })
            }
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/streak-break');
              },
            }}
          />
        )}
        <SettingsRow
          testID="settings-no-counters"
          icon="noCounters"
          label={strings.noCounters.title}
          subtitle={strings.noCounters.explanation}
          end={{
            kind: 'switch',
            value: current.noCounters,
            onChange: (noCounters) => {
              update({ noCounters });
            },
          }}
        />
        {edition.isFeatureEnabled('selfCheck') && (
          <SettingsRow
            testID="settings-self-check"
            icon="selfCheck"
            label={strings.selfCheck}
            subtitle={subtitles.selfCheck}
            end={{
              kind: 'switch',
              value: current.selfCheck,
              onChange: (selfCheck) => {
                update({ selfCheck });
              },
            }}
          />
        )}
        <SettingsRow
          testID="settings-row-hidden"
          icon="hidden"
          label={strings.rows.hidden}
          subtitle={subtitles.hidden}
          end={{
            kind: 'chevron',
            value: rows.hiddenSummary,
            onPress: () => {
              openScreen('/settings/hidden');
            },
          }}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}
