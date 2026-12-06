import { FeedError, useTokens } from '@slovo/ui';
import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { MascotAs } from '@/mascot/mascot';

const strings = editionStrings.notFound;

/**
 * A link to a page the app doesn't have, `slovo://<unknown>`: the Mascot
 * asleep, «Сторінку не знайдено», why, and «На головну», as a dead
 * Collection Link shows (app pass 06.12).
 */
export default function NotFoundScreen() {
  const { colors } = useTokens();
  const router = useRouter();
  return (
    <SafeAreaView
      testID="not-found"
      edges={['top', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <FeedError
        title={strings.title}
        message={strings.message}
        retry={strings.home}
        onRetry={() => {
          router.navigate('/');
        }}
        art={<MascotAs state="sleeps" />}
        testID="not-found-error"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
