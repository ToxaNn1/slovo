import { fill } from '@slovo/contracts';
import { ConfirmationDialog, SettingsActionCard, SettingsGroup, SettingsRow } from '@slovo/ui';

import { AccountRow } from '@/account/account-row';
import { editionStrings } from '@/edition/edition';
import { SettingsSection } from '@/settings/settings-list-groups';
import type { AccountRows, ProgressResetAsk } from '@/settings/settings-list-state';

const strings = editionStrings.settings;
const subtitles = strings.rowSubtitles;

/** «Акаунт»: the Account, «Конфіденційність», «Допомога» and «Про SLOVO» with the installed version. */
export function AccountGroup({
  rows,
  openScreen,
}: {
  rows: AccountRows;
  openScreen: (href: string) => boolean;
}) {
  const { build } = rows;
  return (
    <SettingsSection testID="settings-group-account">
      <SettingsGroup title={strings.groups.account}>
        {rows.accountOpening !== undefined && <AccountRow opening={rows.accountOpening} />}
        {/* One condition per row: the group draws its hairlines between its children, and a fragment is one child. */}
        {rows.privacyShown && (
          <SettingsRow
            testID="settings-row-privacy"
            icon="privacy"
            label={strings.rows.privacy}
            subtitle={subtitles.privacy}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/privacy');
              },
            }}
          />
        )}
        <SettingsRow
          testID="settings-row-help"
          icon="help"
          label={strings.rows.help}
          subtitle={subtitles.help}
          end={{
            kind: 'chevron',
            onPress: () => {
              openScreen('/settings/help');
            },
          }}
        />
        <SettingsRow
          testID="settings-row-about"
          icon="about"
          label={strings.rows.about}
          // «Версія <version> (<build>)» (ADR 0044); «Версія <version>» without a build of the app's own.
          subtitle={
            build.build === undefined
              ? fill(strings.about.versionAlone, { version: build.version })
              : fill(subtitles.about, { version: build.version, build: build.build })
          }
          end={{
            kind: 'chevron',
            onPress: () => {
              openScreen('/settings/about');
            },
          }}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}

/** The «Скинути прогрес» card under the groups. */
export function ProgressResetCard({ reset }: { reset: ProgressResetAsk }) {
  return (
    <SettingsSection>
      <SettingsActionCard
        testID="settings-reset"
        label={strings.progressReset.button}
        onPress={reset.ask}
      />
    </SettingsSection>
  );
}

/** The dialog that asks before the progress starts over. */
export function ProgressResetDialog({ reset }: { reset: ProgressResetAsk }) {
  return (
    <ConfirmationDialog
      visible={reset.asking}
      testID="settings-reset-dialog"
      title={strings.progressReset.title}
      message={strings.progressReset.message}
      destructiveLabel={strings.progressReset.confirm}
      cancelLabel={strings.progressReset.cancel}
      onDestructive={reset.confirm}
      onCancel={reset.cancel}
    />
  );
}
