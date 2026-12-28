import { forceUpdateOf, type ForceUpdate, type ForceUpdateFacts } from '@slovo/core';
import { FeedError, useTokens } from '@slovo/ui';
import { useEffect, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { editionStrings } from '../edition/edition';
import { Opened } from '../opened';
import { useOpened, useSubscribed } from '../opening';
import { useShell } from '../shell-value';
import { openStore } from '../edition/store-link';

/**
 * What the force-update minimums of the kept switches answer ask of this
 * device while the `forceUpdate` Feature Switch is in effect. It reads again
 * when a new answer changes them.
 */
export function useForceUpdate(device: ForceUpdateFacts): ForceUpdate {
  return useSubscribed(useOpened(useShell().remoteSwitches), ({ edition, minimums }) =>
    edition.isFeatureEnabled('forceUpdate') ? forceUpdateOf(minimums, device) : 'none',
  );
}

/**
 * The gate of the force update (ADR 0089), over the remote switches alone:
 * below the hard minimum the blocking screen draws instead of `children`, so
 * no screen under it mounts, even when the Language Pack fails to open; below
 * the soft one the Dashboard asks with a sheet (`UpdateOffer`). The Language
 * Pack opens over the remote switches, so their failure is its failure.
 */
export function ForceUpdateGate({
  device,
  children,
}: {
  device: ForceUpdateFacts;
  children: ReactNode;
}) {
  return (
    <Opened opening={useShell().remoteSwitches} failedTestID="language-pack-failed">
      <ForceUpdateInEffect device={device}>{children}</ForceUpdateInEffect>
    </Opened>
  );
}

function ForceUpdateInEffect({
  device,
  children,
}: {
  device: ForceUpdateFacts;
  children: ReactNode;
}) {
  return useForceUpdate(device) === 'blocking' ? <BlockingScreen device={device} /> : children;
}

/** The blocking screen: no close, and Android's back button does nothing. */
function BlockingScreen({ device }: { device: ForceUpdateFacts }) {
  const { colors } = useTokens();
  const { title, body, button } = editionStrings.forceUpdate;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      subscription.remove();
    };
  }, []);
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FeedError
        title={title}
        message={body}
        retry={button}
        onRetry={() => {
          openStore(device.platform);
        }}
        testID="force-update-blocking"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
