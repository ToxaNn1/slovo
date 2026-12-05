import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { onboardingLayout, space } from '../tokens';

/**
 * A step's content under its red top: a `framed` content takes the room and
 * never scrolls; any other scrolls and reports its height (`onHeight`), with
 * the buttons (`footerBar`) scrolled after it when `inline`.
 */
export function OnboardingStepContent({
  framed,
  inline,
  footerBar,
  onHeight,
  children,
}: {
  framed: boolean;
  inline: boolean;
  footerBar: ReactNode;
  onHeight: (height: number) => void;
  children: ReactNode;
}) {
  if (framed)
    return (
      <View testID="onboarding-content" style={[contentStyles.content, contentStyles.framed]}>
        {children}
      </View>
    );
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      testID="onboarding-content"
      onContentSizeChange={(_, contentHeight) => {
        onHeight(contentHeight);
      }}
      style={styles.scroll}
      contentContainerStyle={inline ? undefined : contentStyles.content}
    >
      {inline ? (
        <>
          <View style={contentStyles.content}>{children}</View>
          {footerBar}
        </>
      ) : (
        children
      )}
    </ScrollView>
  );
}

/** How a step's content is laid out under its red top, which the intro's content shares. */
export const contentStyles = StyleSheet.create({
  // A framed step's content fills the room above the buttons, the card's frame its last block.
  framed: { flex: 1, paddingBottom: space[3] },
  // Never grown to the scroll's height: the step measures how tall its content is.
  content: {
    paddingHorizontal: onboardingLayout.side,
    paddingTop: onboardingLayout.contentTop,
    gap: onboardingLayout.gap,
  },
});

const styles = StyleSheet.create({
  scroll: { flex: 1 },
});
