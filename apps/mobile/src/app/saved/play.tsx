import { UndoToastProvider, useTokens } from '@slovo/ui';
import { Stack, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useGameActions, useGameState } from '@/game/game';
import { GamePlay } from '@/game/game-play';
import { usePlayScreen } from '@/game/play-screen';

/**
 * A List Game over the list «Грати» started it from: its Rounds, then its
 * end, whose «Ще раз!» plays the same list again and «До списку» goes back to
 * it. The edge swipe back is off, so a Round is left only through «Вийти з гри?».
 */
export default function ListGameScreen() {
  const { colors } = useTokens();
  const router = useRouter();
  const { current } = useGameState();
  const { startList, leaveList } = useGameActions();
  const game = current?.list === undefined ? undefined : current;
  usePlayScreen({ on: game !== undefined, leave: leaveList, home: '/saved' });
  return (
    <SafeAreaView
      testID="list-game"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <Stack.Screen options={{ gestureEnabled: false }} />
      <UndoToastProvider>
        {game !== undefined && (
          <GamePlay
            game={game}
            bestResult={undefined}
            onAgain={() => {
              void startList(game.modeId, game.list ?? []);
            }}
            onLeave={() => {
              router.back();
            }}
          />
        )}
      </UndoToastProvider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
