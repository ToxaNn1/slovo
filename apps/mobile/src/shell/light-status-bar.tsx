import { StyleSheet, View } from 'react-native';
import { Screen, ScreenContainer } from 'react-native-screens';

/**
 * Light text in the status bar while the tab screen that draws it is on
 * screen. iOS asks the view controllers for the style, and a tab's own native
 * screen carries none, so it answers with the Theme's and a `StatusBar` changes
 * nothing. A native screen inside it is asked first, so this one, empty and of
 * no size, answers for it.
 */
export function LightStatusBar() {
  return (
    <View pointerEvents="none" style={styles.none}>
      <ScreenContainer style={styles.none}>
        <Screen activityState={2} statusBarStyle="light" style={styles.none} />
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  none: { position: 'absolute', width: 0, height: 0 },
});
